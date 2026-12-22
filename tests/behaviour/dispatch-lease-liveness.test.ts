/**
 * TC-PEAK-010 — the running lane's lease stays live at the derived renewal
 * cadence and is keyed on its own last heartbeat write (GH-413 F-5, AC-F5-2,
 * NFR-10, DM-9, DEC-13, TDR-0078).
 *
 * The lease clock is injected; no wall clock and no sleep participates.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dispatchRenewalCadenceMs } from "../../packages/core/src/app/dispatch";
import {
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import { dispatchAdmissionRefusal } from "../../packages/core/src/app/index";
import type { HarnessLivenessReport } from "../../packages/core/src/contracts/index";
import { createCommandScenario, createPeakScenario } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";
import {
  activeLease,
  claim,
  claimLane,
  recordCount,
  renewLane,
  secondDispatchRefusal,
  singleFlightStore,
  TTL,
} from "../fixtures/queue/single-flight/harness";

const REF = "GH-413";
const LIFENESS = 30_000;

const status = (renewed: Awaited<ReturnType<typeof renewLane>>) =>
  renewed.ok ? "renewed" : "result" in renewed ? renewed.result : renewed.code;

const START_ISO = "2026-11-08T10:00:00.000Z";
const START_MS = Date.parse(START_ISO);
const RETRY_STEP_MS = 11_250;

type LadderAttempt = {
  readonly startMs: number;
  readonly returnedAtMs: number;
  readonly outcome: string;
};

const runRenewalLadder = async (options: {
  readonly label?: string;
  readonly livenessIntervalMs: number;
  readonly leaseTtlMs?: number;
  readonly failureCount: number;
  readonly failureCostMs?: number;
  readonly failureCode?: "state.lock.busy" | "state.store.torn";
  readonly collectAfterPolls: number;
}) => {
  let clockMs = START_MS;
  const attempts: LadderAttempt[] = [];
  const waits: number[] = [];
  const pollTimes: number[] = [];
  let renewals = 0;
  const scenario = createCommandScenario({
    label: `gh611-tc03-${options.label ?? "ladder"}`,
    evidence: COMPLETED_EVIDENCE,
    livenessIntervalMs: options.livenessIntervalMs,
    leaseTtlMs: options.leaseTtlMs ?? TTL,
    nowIso: () => new Date(clockMs).toISOString(),
    claim: { ok: true, leaseId: "lease-1", heartbeatAt: START_ISO },
    renewLease: () => {
      const startMs = clockMs;
      renewals += 1;
      const failureCode = options.failureCode ?? "state.lock.busy";
      if (renewals <= options.failureCount) {
        const cost = options.failureCostMs ?? 0;
        clockMs += cost;
        attempts.push({
          startMs: startMs - START_MS,
          returnedAtMs: clockMs - START_MS,
          outcome: failureCode,
        });
        if (failureCode === "state.store.torn") {
          return { ok: false, kind: "state", code: "state.store.torn" };
        }
        return { ok: false, kind: "state", code: "state.lock.busy" };
      }
      attempts.push({
        startMs: startMs - START_MS,
        returnedAtMs: startMs - START_MS,
        outcome: "renewed",
      });
      return {
        ok: true,
        result: "renewed",
        heartbeatAt: new Date(clockMs).toISOString(),
        leaseId: "lease-1",
      };
    },
    livenessOf: (poll) => {
      pollTimes.push(clockMs - START_MS);
      return {
        readings: [
          {
            kind: "session-traffic",
            status: "sourced",
            value: poll,
            observedAt: new Date(clockMs).toISOString(),
          },
          {
            kind: "process",
            status: "sourced",
            value: poll,
            observedAt: new Date(clockMs).toISOString(),
          },
        ],
      };
    },
    collectAfterPolls: options.collectAfterPolls,
    waitForCadence: (ms) => {
      waits.push(ms);
      clockMs += ms;
      return { promise: Promise.resolve(), cancel: () => {} };
    },
  });
  try {
    const run = await scenario.invoke(["dispatch", REF, "--json"]);
    const read = readDispatchAttempts(scenario.state.store);
    if (!read.ok) throw new Error("attempt read failed");
    return {
      exit: run.exit,
      attempts,
      waits,
      pollTimes,
      livenessPolls: scenario.scripted.livenessPolls(),
      evidenceRefs: read.records[0]?.evidenceRefs ?? [],
    };
  } finally {
    scenario.dispose();
  }
};

describe("TC-PEAK-010 the renewal cadence is min(liveness, TTL/2)", () => {
  test("the default interval keeps the liveness cadence and an interval above the TTL halves", () => {
    expect(dispatchRenewalCadenceMs(30_000, 90_000)).toBe(30_000);
    expect(dispatchRenewalCadenceMs(120_000, 90_000)).toBe(45_000);
    expect(dispatchRenewalCadenceMs(90_000, 90_000)).toBe(45_000);
  }, 30_000);
});

describe("TC-PEAK-010 a running lane's lease stays live across several TTLs", () => {
  test("a second dispatch is refused queue.single-flight before, at and after each boundary", async () => {
    const single = singleFlightStore("gh413-running-lease", REF);
    try {
      const t0 = single.nowMs();
      const claimed = await claimLane(single, REF);
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;
      expect(claimed.heartbeatAt).toBeDefined();
      let heartbeat = claimed.heartbeatAt as string;
      const cadence = dispatchRenewalCadenceMs(LIFENESS, TTL);
      expect(cadence).toBe(30_000);
      const boundaries = [TTL, 2 * TTL, 3 * TTL];
      for (let elapsed = 0; elapsed <= 3 * TTL; elapsed += cadence) {
        single.setNowMs(t0 + elapsed);
        // The second dispatch is refused at the wall-clock point, including
        // just before, exactly at, and just after each TTL multiple.
        const refused = dispatchAdmissionRefusal(single.store, {
          ref: REF,
          nowMs: single.nowMs(),
        });
        expect(refused?.code, `at ${elapsed}`).toBe("queue.single-flight");
        expect(refused?.holder).toBe("dispatch");
        const probe = await secondDispatchRefusal(single, REF);
        expect(probe.ok, `probe at ${elapsed}`).toBe(false);
        const renewed = renewLane(single, {
          ref: REF,
          holder: "dispatch",
          expectedHeartbeatAt: heartbeat,
        });
        expect(status(renewed), `renew at ${elapsed}`).toBe("renewed");
        if (!renewed.ok) continue;
        heartbeat = renewed.heartbeatAt;
        const live = activeLease(single).find((lease) => lease.ref === REF);
        expect(live?.heartbeatAgeMs).toBeLessThan(TTL);
      }
      expect(boundaries.every((boundary) => boundary % cadence === 0)).toBe(true);
    } finally {
      single.dispose();
    }
  }, 30_000);

  test("without renewal the heartbeat reaches the TTL and the delivered stale takeover admits", async () => {
    const single = singleFlightStore("gh413-running-stale", REF);
    try {
      const t0 = single.nowMs();
      const claimed = await claimLane(single, REF);
      expect(claimed.ok).toBe(true);
      single.setNowMs(t0 + TTL);
      expect(
        dispatchAdmissionRefusal(single.store, { ref: REF, nowMs: single.nowMs() }),
      ).toBeUndefined();
      const takeover = await secondDispatchRefusal(single, REF);
      expect(takeover.ok).toBe(true);
    } finally {
      single.dispose();
    }
  }, 30_000);

  test("an interval at or above the TTL still keeps the heartbeat below the TTL", async () => {
    const single = singleFlightStore("gh413-interval-above-ttl", REF);
    try {
      const t0 = single.nowMs();
      const claimed = await claimLane(single, REF);
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;
      let heartbeat = claimed.heartbeatAt as string;
      const cadence = dispatchRenewalCadenceMs(120_000, TTL);
      expect(cadence).toBe(45_000);
      for (let elapsed = 0; elapsed <= 3 * TTL; elapsed += cadence) {
        single.setNowMs(t0 + elapsed);
        const refused = dispatchAdmissionRefusal(single.store, {
          ref: REF,
          nowMs: single.nowMs(),
        });
        expect(refused?.code, `at ${elapsed}`).toBe("queue.single-flight");
        const renewed = renewLane(single, {
          ref: REF,
          holder: "dispatch",
          expectedHeartbeatAt: heartbeat,
        });
        expect(status(renewed), `renew at ${elapsed}`).toBe("renewed");
        if (!renewed.ok) continue;
        heartbeat = renewed.heartbeatAt;
        expect(activeLease(single).find((lease) => lease.ref === REF)?.heartbeatAgeMs).toBeLessThan(
          TTL,
        );
      }
    } finally {
      single.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 heartbeat ownership is the invocation's own last write", () => {
  test("a later writer's heartbeat makes the earlier renewal a no-op that appends nothing", async () => {
    const single = singleFlightStore("gh413-heartbeat-ownership", REF);
    try {
      const t0 = single.nowMs();
      const claimed = await claimLane(single, REF);
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;
      const firstHeartbeat = claimed.heartbeatAt as string;
      // A second writer takes the delivered same-holder renewed arm through the
      // queue claim (the dispatch admission itself never renews).
      single.setNowMs(t0 + 10_000);
      const successor = claim(single, { ref: REF, holder: "dispatch" });
      expect(successor.ok).toBe(true);
      if (!successor.ok) return;
      expect(successor.value.lease.heartbeatAt).not.toBe(firstHeartbeat);
      const before = recordCount(single);
      const noop = renewLane(single, {
        ref: REF,
        holder: "dispatch",
        expectedHeartbeatAt: firstHeartbeat,
      });
      expect(status(noop)).toBe("not-owned");
      expect(recordCount(single)).toBe(before);
      const live = activeLease(single).find((lease) => lease.ref === REF);
      expect(live?.heartbeatAt).toBe(successor.value.lease.heartbeatAt);
    } finally {
      single.dispose();
    }
  }, 30_000);

  test("a same-holder re-dispatch over a stale lease preserves the lease id when no run is in flight or the harness lacks session-introspection; the earlier invocation loses ownership", async () => {
    const single = singleFlightStore("gh413-redispatch", REF);
    try {
      const t0 = single.nowMs();
      const claimed = await claimLane(single, REF);
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;
      const firstHeartbeat = claimed.heartbeatAt as string;
      const firstLeaseId = claimed.leaseId;
      // After the TTL a second dispatch takes the delivered `renewed` arm: no
      // session-introspection is composed and no in-flight run is recorded, so
      // GH-611's stale same-ref confirmation supplies no refusal.
      single.setNowMs(t0 + TTL + 1_000);
      const successor = await claimLane(single, REF);
      expect(successor.ok).toBe(true);
      if (!successor.ok) return;
      expect(successor.leaseId).toBe(firstLeaseId);
      const before = recordCount(single);
      const noop = renewLane(single, {
        ref: REF,
        holder: "dispatch",
        expectedHeartbeatAt: firstHeartbeat,
      });
      expect(status(noop)).toBe("not-owned");
      expect(recordCount(single)).toBe(before);
      const live = activeLease(single).find((lease) => lease.ref === REF);
      expect(live?.leaseId).toBe(firstLeaseId);
      expect(live?.heartbeatAt).toBe(successor.heartbeatAt);
    } finally {
      single.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 the renewal never passes the owner-hold gate", () => {
  test("the run-path renewal source names no owner hold", () => {
    const source = readFileSync(join(process.cwd(), "packages/core/src/app/queue.ts"), "utf8");
    const start = source.indexOf("export const renewDispatchLease");
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("\n/**", start);
    const body = source.slice(start, end === -1 ? undefined : end);
    expect(body).not.toContain("ownerHold");
    expect(body).not.toContain("OwnerHold");
  }, 30_000);
});

describe("TC-PEAK-010 the engine surfaces a renewal failure; state.lock.busy retries one derived step and other state failures retry the next cadence", () => {
  const sourced = (value: number): HarnessLivenessReport => ({
    readings: [
      { kind: "session-traffic", status: "sourced", value, observedAt: "2026-11-08T10:00:00.000Z" },
      { kind: "process", status: "sourced", value, observedAt: "2026-11-08T10:00:00.000Z" },
    ],
  });

  test("one failing state.lock.busy renewal is bounded evidence and retries one derived step after it returns", async () => {
    const result = await runRenewalLadder({
      label: "busy-retry",
      livenessIntervalMs: LIFENESS,
      failureCount: 1,
      failureCostMs: 0,
      collectAfterPolls: 4,
    });
    expect(result.exit).toBe(0);
    expect(result.attempts.slice(0, 2).map((attempt) => attempt.startMs)).toEqual([30_000, 41_250]);
    expect(result.attempts[0]?.outcome).toBe("state.lock.busy");
    expect(result.attempts[1]?.outcome).toBe("renewed");
    expect(result.evidenceRefs.filter((ref) => ref === "lease:renewal-failed")).toEqual([
      "lease:renewal-failed",
    ]);
  }, 30_000);

  test("a non-contention state failure is bounded evidence and retries the next cadence", async () => {
    const result = await runRenewalLadder({
      label: "torn-next-cadence",
      livenessIntervalMs: LIFENESS,
      failureCount: 1,
      failureCostMs: 0,
      failureCode: "state.store.torn",
      collectAfterPolls: 4,
    });
    expect(result.exit).toBe(0);
    expect(result.attempts.slice(0, 2).map((attempt) => attempt.startMs)).toEqual([30_000, 60_000]);
    expect(result.attempts[0]?.outcome).toBe("state.store.torn");
    expect(result.attempts[1]?.outcome).toBe("renewed");
    expect(result.evidenceRefs.filter((ref) => ref === "lease:renewal-failed")).toEqual([
      "lease:renewal-failed",
    ]);
  }, 30_000);

  test("a lost lease takes no owner act and returns with lease:not-owned", async () => {
    let clockMs = Date.parse("2026-11-08T10:00:00.000Z");
    const scenario = createCommandScenario({
      evidence: COMPLETED_EVIDENCE,
      livenessIntervalMs: LIFENESS,
      leaseTtlMs: TTL,
      nowIso: () => {
        clockMs += 5_000;
        return new Date(clockMs).toISOString();
      },
      claim: {
        ok: true,
        leaseId: "lease-1",
        heartbeatAt: new Date(clockMs).toISOString(),
      },
      renewLease: () => ({ ok: false, result: "not-owned" }),
      livenessOf: () => sourced(1),
      collectAfterPolls: 4,
      restartBudget: 3,
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.data?.error?.code).toBe("dispatch.state-unverified");
      expect(scenario.calls.restarts).toHaveLength(0);
      const read = readDispatchAttempts(scenario.state.store);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records[0]?.evidenceRefs).toContain("lease:not-owned");
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 the lease stays live across a park through the engine", () => {
  test("the own-heartbeat renewal runs during the wait and the lane resumes", async () => {
    const renewals: string[] = [];
    let heartbeat = new Date(Date.parse("2026-11-12T06:30:00.000Z")).toISOString();
    const { scenario } = createPeakScenario({
      label: "gh413-engine-park-lease",
      startMs: Date.parse("2026-11-12T06:30:00.000Z"),
      rules: {
        delivery: {
          windows: [
            {
              timezone: "UTC",
              startSecondsOfDay: 6 * 3_600,
              endSecondsOfDay: 10 * 3_600,
              multiplier: 2,
              bufferBeforeSeconds: 0,
              bufferAfterSeconds: 0,
            },
          ],
          graceSecondsDefault: 20,
          graceSecondsMax: 60,
        },
      },
      nomination: "delivery",
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: heartbeat },
      renewLease: ({ expectedHeartbeatAt }) => {
        renewals.push(expectedHeartbeatAt);
        heartbeat = new Date(Date.parse(heartbeat) + 1_000).toISOString();
        return { ok: true, result: "renewed", heartbeatAt: heartbeat, leaseId: "lease-1" };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(renewals.length).toBeGreaterThan(1);
      expect(renewals[0]).toBe("2026-11-12T06:30:00.000Z");
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 a lost lease on a clean session exit takes no owner act", () => {
  test("the invocation returns state-unverified with no release and lease:not-owned", async () => {
    let clockMs = Date.parse("2026-11-08T10:00:00.000Z");
    const scenario = createCommandScenario({
      evidence: COMPLETED_EVIDENCE,
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      nowIso: () => {
        clockMs += 5_000;
        return new Date(clockMs).toISOString();
      },
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: new Date(clockMs).toISOString() },
      renewLease: () => ({ ok: false, result: "not-owned" }),
      livenessOf: (poll) => ({
        readings: [
          {
            kind: "session-traffic",
            status: "sourced",
            value: poll,
            observedAt: "2026-11-08T10:00:00.000Z",
          },
          {
            kind: "process",
            status: "sourced",
            value: poll,
            observedAt: "2026-11-08T10:00:00.000Z",
          },
        ],
      }),
      collectAfterPolls: 4,
      restartBudget: 3,
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.data?.result).toBe("state-unverified");
      expect(run.envelope?.data?.lastMessage).toContain(
        "the lease was no longer this invocation's",
      );
      expect(scenario.calls.releases).toHaveLength(0);
      const lanes = readDispatchLanes(scenario.state.store);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) {
        expect(lanes.records.some((record) => record.state === "terminal")).toBe(false);
      }
      const read = readDispatchAttempts(scenario.state.store);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records[0]?.evidenceRefs).toContain("lease:not-owned");
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 the withhold renews rather than letting the heartbeat reach the TTL", () => {
  test("a clean session end renews inside the grace-plus-cadence withhold", async () => {
    const renewals: string[] = [];
    let heartbeat = "2026-11-12T11:00:00.000Z";
    const { scenario } = createPeakScenario({
      label: "gh413-withhold-renewal",
      startMs: Date.parse("2026-11-12T11:00:00.000Z"),
      rules: { delivery: undefined },
      nomination: "delivery",
      watchEnabled: false,
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: heartbeat },
      renewLease: ({ expectedHeartbeatAt }) => {
        renewals.push(expectedHeartbeatAt);
        heartbeat = new Date(Date.parse(heartbeat) + 1_000).toISOString();
        return { ok: true, result: "renewed", heartbeatAt: heartbeat, leaseId: "lease-1" };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(renewals.length).toBeGreaterThan(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 the withhold keeps the lease live when the interval is above the TTL", () => {
  test("the heartbeat age on return stays below the TTL at a 120 s interval", async () => {
    const start = Date.parse("2026-11-12T11:00:00.000Z");
    let heartbeat = new Date(start).toISOString();
    const renewals: number[] = [];
    let peakRef: { readonly clock: { readonly iso: () => string } } | undefined;
    const { peak, scenario } = createPeakScenario({
      label: "gh413-withhold-above-ttl",
      startMs: start,
      rules: { delivery: undefined },
      nomination: "delivery",
      watchEnabled: false,
      livenessIntervalMs: 120_000,
      leaseTtlMs: 90_000,
      claim: { ok: true, leaseId: "lease-1", heartbeatAt: heartbeat },
      renewLease: () => {
        renewals.push(Date.parse(heartbeat));
        heartbeat = peakRef?.clock.iso() ?? new Date(Date.parse(heartbeat) + 1_000).toISOString();
        return { ok: true, result: "renewed", heartbeatAt: heartbeat, leaseId: "lease-1" };
      },
    });
    peakRef = peak;
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(renewals.length).toBeGreaterThanOrEqual(2);
      const age = peak.clock.nowMs() - Date.parse(heartbeat);
      expect(age).toBeLessThan(90_000);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-PEAK-010 a lease lost inside the withhold returns before the derivation", () => {
  test("the invocation returns state-unverified, appends no terminal lane record, and releases nothing", async () => {
    const startedAt = Date.parse("2026-11-12T11:00:00.000Z");
    let peakRef: { readonly clock: { readonly nowMs: () => number } } | undefined;
    const { peak, scenario } = createPeakScenario({
      label: "gh413-lost-in-withhold",
      startMs: startedAt,
      rules: { delivery: undefined },
      nomination: "delivery",
      watchEnabled: false,
      claim: {
        ok: true,
        leaseId: "lease-1",
        heartbeatAt: new Date(startedAt).toISOString(),
      },
      renewLease: () => {
        const now = peakRef?.clock.nowMs() ?? startedAt;
        if (now < startedAt + 80_000) {
          return {
            ok: true,
            result: "renewed",
            heartbeatAt: new Date(now).toISOString(),
            leaseId: "lease-1",
          };
        }
        return { ok: false, result: "not-owned" };
      },
      collectAfterPolls: 3,
    });
    peakRef = peak;
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.data?.lastMessage).toContain("during the post-session withhold");
      expect(scenario.calls.releases).toHaveLength(0);
      const lanes = readDispatchLanes(scenario.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.records.some((record) => record.state === "terminal")).toBe(false);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-611 TC-03 — state.lock.busy renewal retry ladders and bounded evidence  */
/* ------------------------------------------------------------------------- */

describe("GH-611 TC-03 state.lock.busy renewal retry ladders", () => {
  const expectRetryBound = (attempts: readonly LadderAttempt[]) => {
    for (let index = 1; index < attempts.length; index += 1) {
      const previous = attempts[index - 1];
      const next = attempts[index];
      if (previous === undefined || next === undefined) continue;
      expect(next.startMs - previous.returnedAtMs).toBeLessThanOrEqual(RETRY_STEP_MS);
    }
  };

  test("at the defaults with the 8,000 ms fence wait three refusals are survived: 30,000, 49,250, 68,500 and 87,750 ms", async () => {
    const result = await runRenewalLadder({
      label: "default-8s",
      livenessIntervalMs: LIFENESS,
      failureCount: 3,
      failureCostMs: 8_000,
      collectAfterPolls: 4,
    });
    expect(result.exit).toBe(0);
    expect(result.attempts.map((attempt) => attempt.startMs)).toEqual([
      30_000, 49_250, 68_500, 87_750,
    ]);
    expect(result.attempts.map((attempt) => attempt.outcome)).toEqual([
      "state.lock.busy",
      "state.lock.busy",
      "state.lock.busy",
      "renewed",
    ]);
    expect(result.attempts.every((attempt) => attempt.startMs < TTL)).toBe(true);
    expectRetryBound(result.attempts);
    expect(result.pollTimes).toEqual([0, 30_000, 60_000, 90_000]);
    expect(result.evidenceRefs.filter((ref) => ref === "lease:renewal-failed")).toEqual([
      "lease:renewal-failed",
    ]);
  }, 30_000);

  test("at the defaults with zero wait five refusals are survived: 30,000, 41,250, 52,500, 63,750, 75,000 and 86,250 ms", async () => {
    const result = await runRenewalLadder({
      label: "default-0s",
      livenessIntervalMs: LIFENESS,
      failureCount: 5,
      failureCostMs: 0,
      collectAfterPolls: 4,
    });
    expect(result.exit).toBe(0);
    expect(result.attempts.map((attempt) => attempt.startMs)).toEqual([
      30_000, 41_250, 52_500, 63_750, 75_000, 86_250,
    ]);
    expect(result.attempts[result.attempts.length - 1]?.outcome).toBe("renewed");
    expect(result.attempts.every((attempt) => attempt.startMs < TTL)).toBe(true);
    expectRetryBound(result.attempts);
    expect(result.evidenceRefs.filter((ref) => ref === "lease:renewal-failed")).toEqual([
      "lease:renewal-failed",
    ]);
  }, 30_000);

  test("at the widest 45,000 ms cadence with the 8,000 ms fence wait two refusals are survived: 45,000, 64,250 and 83,500 ms", async () => {
    const result = await runRenewalLadder({
      label: "widest-8s",
      livenessIntervalMs: 120_000,
      failureCount: 2,
      failureCostMs: 8_000,
      collectAfterPolls: 2,
    });
    expect(result.exit).toBe(0);
    expect(dispatchRenewalCadenceMs(120_000, TTL)).toBe(45_000);
    expect(result.attempts.map((attempt) => attempt.startMs)).toEqual([45_000, 64_250, 83_500]);
    expect(result.attempts[result.attempts.length - 1]?.outcome).toBe("renewed");
    expect(result.attempts.every((attempt) => attempt.startMs < TTL)).toBe(true);
    expectRetryBound(result.attempts);
    // The renewal-only wakes at 64,250 and 83,500 ms advance no observation count.
    expect(result.pollTimes).toEqual([0, 120_000]);
    expect(result.evidenceRefs.filter((ref) => ref === "lease:renewal-failed")).toEqual([
      "lease:renewal-failed",
    ]);
  }, 30_000);

  test("at the widest 45,000 ms cadence with zero wait three refusals are survived: 45,000, 56,250, 67,500 and 78,750 ms", async () => {
    const result = await runRenewalLadder({
      label: "widest-0s",
      livenessIntervalMs: 120_000,
      failureCount: 3,
      failureCostMs: 0,
      collectAfterPolls: 2,
    });
    expect(result.exit).toBe(0);
    expect(result.attempts.map((attempt) => attempt.startMs)).toEqual([
      45_000, 56_250, 67_500, 78_750,
    ]);
    expect(result.attempts[result.attempts.length - 1]?.outcome).toBe("renewed");
    expect(result.attempts.every((attempt) => attempt.startMs < TTL)).toBe(true);
    expectRetryBound(result.attempts);
    expect(result.pollTimes).toEqual([0, 120_000]);
  }, 30_000);

  test("at the 30,000 ms cap fence wait one refusal is survived: 30,000 and 71,250 ms", async () => {
    const result = await runRenewalLadder({
      label: "cap-30s",
      livenessIntervalMs: LIFENESS,
      failureCount: 1,
      failureCostMs: 30_000,
      collectAfterPolls: 4,
    });
    expect(result.exit).toBe(0);
    expect(result.attempts.map((attempt) => attempt.startMs)).toEqual([30_000, 71_250]);
    expect(result.attempts[0]?.outcome).toBe("state.lock.busy");
    expect(result.attempts[1]?.outcome).toBe("renewed");
    expect(result.attempts.every((attempt) => attempt.startMs < TTL)).toBe(true);
    expectRetryBound(result.attempts);
    expect(result.evidenceRefs.filter((ref) => ref === "lease:renewal-failed")).toEqual([
      "lease:renewal-failed",
    ]);
  }, 30_000);

  test("a renewal-only wake advances no withhold span or observation count", async () => {
    const startMs = Date.parse("2026-11-12T11:00:00.000Z");
    const attemptStarts: number[] = [];
    let renewals = 0;
    const { peak, scenario } = createPeakScenario({
      label: "gh611-tc03-withhold-counts",
      startMs,
      rules: { delivery: undefined },
      nomination: "delivery",
      watchEnabled: false,
      livenessIntervalMs: 120_000,
      leaseTtlMs: TTL,
      collectAfterPolls: 2,
      claim: {
        ok: true,
        leaseId: "lease-1",
        heartbeatAt: new Date(startMs).toISOString(),
      },
      renewLease: () => {
        renewals += 1;
        attemptStarts.push(peak.clock.nowMs() - startMs);
        return { ok: false, kind: "state", code: "state.lock.busy" };
      },
    });
    try {
      const run = await scenario.invoke(["dispatch", REF, "--json"]);
      expect(run.exit).toBe(0);
      // Observation: poll at 0 and 120,000 ms only. Withhold: ceil((20,000 + 120,000) / 45,000) = 4 own spans of 45,000 ms.
      expect(peak.clock.nowMs() - startMs).toBe(120_000 + 4 * 45_000);
      expect(renewals).toBeGreaterThan(4);
      for (let index = 1; index < attemptStarts.length; index += 1) {
        const previous = attemptStarts[index - 1];
        const next = attemptStarts[index];
        if (previous === undefined || next === undefined) continue;
        expect(next - previous).toBe(RETRY_STEP_MS);
      }
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});
