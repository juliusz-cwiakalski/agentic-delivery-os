/**
 * TC-PEAK-037 — a complete park and resume loses nothing, reuses the recorded
 * session, and keeps one active park (GH-413 F-5, AC-F5-1, NFR-4, DM-1, DM-9).
 */
import { describe, expect, test } from "bun:test";
import { type DispatchPorts, runDispatch } from "../../packages/core/src/app/dispatch";
import { readDispatchLanes } from "../../packages/core/src/app/dispatch-ledger";
import type {
  HarnessEvidence,
  HarnessResult,
  HarnessSessionHandle,
  HarnessSessionPort,
  QueueParkRecord,
  StateRecord,
} from "../../packages/core/src/contracts/index";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import { classifyHarnessEvidence } from "../../packages/core/src/domain/harness-classify";
import { createPeakScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE, createDispatchState } from "../fixtures/dispatch/harness";
import {
  atUtcHour,
  RULES_BY_PROFILE,
  SINGLE_WINDOW_RULES,
} from "../fixtures/provider/profile/gh413-rules";

describe("TC-PEAK-037 a complete episode preserves the session and the work", () => {
  test("one spawn, one resume, one active park, and no second session", async () => {
    const { peak, scenario } = createPeakScenario({
      label: "gh413-preservation",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(scenario.scripted.calls.filter((call) => call === "spawn")).toHaveLength(1);
      expect(scenario.scripted.calls.filter((call) => call === "resume")).toHaveLength(1);
      const parked = peak.parks.filter((park) => park.cause === "peak-window");
      expect(parked.filter((park) => park.recoveryState === "parked")).toHaveLength(1);
      expect(parked.filter((park) => park.recoveryState === "recovered")).toHaveLength(1);
      const lanes = readDispatchLanes(scenario.state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const sessions = new Set(lanes.records.map((record) => record.sessionId));
      expect(sessions.size).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-02 — preserved-state restart on the substituted seat             */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-02 a seat switch restarts the same session without a second session", () => {
  test("one bounded-grace stop, preserved-state resume on the substituted seat in the same worktree and base, no fresh spawn", async () => {
    const state = createDispatchState("gh421-tc02");
    let nowMs = Date.parse("2026-11-12T05:59:30.000Z");
    let resolveCollect: (() => void) | undefined;
    let collectAutoResolves = false;
    const stopCalls: { readonly graceMs: number }[] = [];
    const parks: QueueParkRecord[] = [];
    const spawns: Array<{
      readonly at: string;
      readonly binding: string | undefined;
      readonly workDirectory: string;
      readonly sessionId: string;
    }> = [];
    const resumes: Array<{
      readonly at: string;
      readonly binding: string | undefined;
      readonly workDirectory: string;
      readonly sessionId: string;
    }> = [];
    const handle: HarnessSessionHandle = {
      harnessKind: "opencode",
      sessionId: "session-preserved-1",
      treeRoot: "/tmp/session-preserved-1",
      workItemRef: "GH-413",
    };
    const harness: HarnessSessionPort = {
      spawn: async (input) => {
        spawns.push({
          at: new Date(nowMs).toISOString(),
          binding: input.binding?.resolvedModel,
          workDirectory: input.descriptor.workDirectory,
          sessionId: handle.sessionId,
        });
        return { ok: true, value: handle };
      },
      deliver: async () => ({ ok: true, value: handle }),
      resume: async (input) => {
        resumes.push({
          at: new Date(nowMs).toISOString(),
          binding: input.binding?.resolvedModel,
          workDirectory: input.descriptor?.workDirectory ?? "",
          sessionId: input.handle.sessionId,
        });
        return { ok: true, value: input.handle };
      },
      collect: async (): Promise<HarnessResult<HarnessEvidence>> => {
        if (collectAutoResolves) return { ok: true, value: COMPLETED_EVIDENCE };
        return new Promise((resolve) => {
          resolveCollect = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
        });
      },
      classify: (input) => classifyHarnessEvidence(input),
      liveness: async () => ({
        ok: true,
        value: {
          readings: [
            {
              kind: "session-traffic",
              status: "sourced",
              value: 1,
              observedAt: new Date(nowMs).toISOString(),
            },
            {
              kind: "process",
              status: "sourced",
              value: 1,
              observedAt: new Date(nowMs).toISOString(),
            },
          ],
        },
      }),
      listSessions: async () => ({ ok: true, value: { handles: [handle] } }),
    };
    const finishCollect = (): void => {
      collectAutoResolves = true;
      const resolve = resolveCollect;
      resolveCollect = undefined;
      resolve?.();
    };
    const ports: DispatchPorts = {
      store: state.store,
      fenceToken: state.fenceToken,
      harness,
      harnessKind: "opencode",
      descriptor: { kind: "host", workDirectory: state.root, environment: [] },
      prompt: "deliver GH-413",
      ref: "GH-413",
      evidenceClass: "pilot",
      repository: "github.com/owner/repo",
      handoverState: "dual-run",
      nowIso: () => new Date(nowMs).toISOString(),
      newAttemptId: () => "attempt-gh421-tc02",
      newDivergenceId: () => "DIV-gh421-tc02",
      readTruth: async () => readsFrom(),
      claimLease: () => ({ ok: true, leaseId: "lease-gh421-tc02" }),
      releaseLease: () => true,
      phaseLedger: { completed: 3, total: 9, variant: "full" },
      laneOwner: { processId: 4242, startedAt: "2026-11-12T05:59:30.000Z" },
      baseRef: "feat/GH-421/lane-survives-provider-exhaustion",
      harnessBinding: {
        agent: "pm",
        seat: "pm",
        resolvedModel: "coding-plan/claude-opus",
      },
      nominate: () => ({ ok: true, profile: "delivery" }),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      killGraceMs: 20_000,
      waitForCadence: (cadenceMs) => {
        let cancelled = false;
        const promise = Promise.resolve().then(() => {
          if (!cancelled) nowMs += cadenceMs;
        });
        return {
          promise,
          cancel: () => {
            cancelled = true;
          },
        };
      },
      peak: {
        watchEnabled: true,
        rulesFor: (profile) => (profile === "delivery" ? SINGLE_WINDOW_RULES : undefined),
        parks: () => parks,
        recoverParks: () => ({ ok: true }),
        unexpiredStandingPark: () => undefined,
        stop: async ({ graceMs }) => {
          stopCalls.push({ graceMs });
          finishCollect();
          return "preserved";
        },
        appendPark: (record) => {
          parks.push(record);
          return true;
        },
        appendRecovery: (record) => {
          parks.push(record);
          return true;
        },
        holdActive: () => false,
        newEpisodeId: (ref) => `episode-${ref}-1`,
        branch: () => "feat/GH-421/lane-survives-provider-exhaustion",
        resumeSession: async () => true,
        reenter: async () => true,
        restartCount: () => 0,
        restartBound: () => 3,
        economics: () => ({ prefillCost: null, uniqueProgress: null }),
        recoveryAdmission: "budget-only",
        escalate: () => {},
        seatsForLane: ({ profile }) => [
          {
            seat: "pm",
            provider: "coding-plan",
            model: "coding-plan/claude-opus",
            ...(profile === undefined ? {} : { profile }),
          },
        ],
        seatSubstitute: (request) =>
          request.seat === "pm" && request.provider === "coding-plan"
            ? {
                seat: "pm",
                toProvider: "deepseek",
                toModel: "deepseek/deepseek-reasoner",
                toProfile: "backup",
                cause: request.cause,
              }
            : undefined,
        newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}-preserved`,
      },
    };
    try {
      const result = await runDispatch(ports);
      expect(result.ok).toBe(true);
      // Exactly one bounded-grace stop, no park because the seat switched.
      expect(stopCalls).toEqual([{ graceMs: 20_000 }]);
      expect(parks).toEqual([]);
      // No second session and no fresh spawn: the same handle is resumed.
      expect(spawns).toHaveLength(1);
      expect(resumes.length).toBeGreaterThanOrEqual(1);
      expect(resumes.every((call) => call.sessionId === handle.sessionId)).toBe(true);
      // Preserved-state restart on the substituted seat, same worktree.
      expect(spawns[0]?.workDirectory).toBe(state.root);
      expect(spawns[0]?.binding).toBe("coding-plan/claude-opus");
      for (const call of resumes) {
        expect(call.binding).toBe("deepseek/deepseek-reasoner");
        expect(call.workDirectory).toBe(spawns[0]?.workDirectory);
        expect(Date.parse(call.at)).toBeGreaterThanOrEqual(atUtcHour(6));
      }
      const lanes = readDispatchLanes(state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const sessions = new Set(lanes.records.map((record) => record.sessionId));
      expect(sessions.size).toBe(1);
      const activeRecords = lanes.records.filter(
        (record) => record.state === "active" && record.seatSwitches !== undefined,
      );
      expect(activeRecords.length).toBeGreaterThanOrEqual(2);
      expect(activeRecords.every((record) => record.baseRef === ports.baseRef)).toBe(true);
      const latest = lanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]).toMatchObject({
        switchId: "switch-GH-413-pm-preserved",
        seat: "pm",
        fromProvider: "coding-plan",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "backup",
        cause: "peak-window",
      });
    } finally {
      state.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-38 — an unconfirmed stop writes no switch, frame, or restart     */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-38 an unconfirmed switch stop writes no seat switch or restart", () => {
  test("a {confirmed:false} stop leaves no seatSwitches, switched frame, onSeatSwitch call, or resume", async () => {
    const state = createDispatchState("gh421-tc38");
    let nowMs = Date.parse("2026-11-12T05:59:30.000Z");
    let resolveCollect: (() => void) | undefined;
    const stopCalls: { readonly graceMs: number }[] = [];
    const onSeatSwitchCalls: unknown[] = [];
    const parks: QueueParkRecord[] = [];
    const spawns: number[] = [];
    const resumes: number[] = [];
    const handle: HarnessSessionHandle = {
      harnessKind: "opencode",
      sessionId: "session-unconfirmed-1",
      treeRoot: "/tmp/session-unconfirmed-1",
      workItemRef: "GH-413",
    };
    const harness: HarnessSessionPort = {
      spawn: async () => {
        spawns.push(nowMs);
        return { ok: true, value: handle };
      },
      deliver: async () => ({ ok: true, value: handle }),
      resume: async (input) => {
        resumes.push(nowMs);
        return { ok: true, value: input.handle };
      },
      collect: async (): Promise<HarnessResult<HarnessEvidence>> => {
        return new Promise((resolve) => {
          resolveCollect = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
        });
      },
      classify: (input) => classifyHarnessEvidence(input),
      liveness: async () => ({
        ok: true,
        value: {
          readings: [
            {
              kind: "session-traffic",
              status: "sourced",
              value: 1,
              observedAt: new Date(nowMs).toISOString(),
            },
            {
              kind: "process",
              status: "sourced",
              value: 1,
              observedAt: new Date(nowMs).toISOString(),
            },
          ],
        },
      }),
      listSessions: async () => ({ ok: true, value: { handles: [handle] } }),
    };
    const finishCollect = (): void => {
      const resolve = resolveCollect;
      resolveCollect = undefined;
      resolve?.();
    };
    const ports: DispatchPorts = {
      store: state.store,
      fenceToken: state.fenceToken,
      harness,
      harnessKind: "opencode",
      descriptor: { kind: "host", workDirectory: state.root, environment: [] },
      prompt: "deliver GH-413",
      ref: "GH-413",
      evidenceClass: "pilot",
      repository: "github.com/owner/repo",
      handoverState: "dual-run",
      nowIso: () => new Date(nowMs).toISOString(),
      newAttemptId: () => "attempt-gh421-tc38",
      newDivergenceId: () => "DIV-gh421-tc38",
      readTruth: async () => readsFrom(),
      claimLease: () => ({ ok: true, leaseId: "lease-gh421-tc38" }),
      releaseLease: () => true,
      phaseLedger: { completed: 3, total: 9, variant: "full" },
      laneOwner: { processId: 4242, startedAt: "2026-11-12T05:59:30.000Z" },
      baseRef: "feat/GH-421/lane-survives-provider-exhaustion",
      harnessBinding: {
        agent: "pm",
        seat: "pm",
        resolvedModel: "coding-plan/claude-opus",
      },
      nominate: () => ({ ok: true, profile: "delivery" }),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      killGraceMs: 20_000,
      waitForCadence: (cadenceMs) => {
        let cancelled = false;
        const promise = Promise.resolve().then(() => {
          if (!cancelled) nowMs += cadenceMs;
        });
        return {
          promise,
          cancel: () => {
            cancelled = true;
          },
        };
      },
      peak: {
        watchEnabled: true,
        rulesFor: (profile) => (profile === "delivery" ? SINGLE_WINDOW_RULES : undefined),
        parks: () => parks,
        recoverParks: () => ({ ok: true }),
        unexpiredStandingPark: () => undefined,
        stop: async ({ graceMs }) => {
          stopCalls.push({ graceMs });
          finishCollect();
          return { confirmed: false } as const;
        },
        appendPark: (record) => {
          parks.push(record);
          return true;
        },
        appendRecovery: (record) => {
          parks.push(record);
          return true;
        },
        holdActive: () => false,
        newEpisodeId: (ref) => `episode-${ref}-1`,
        branch: () => "feat/GH-421/lane-survives-provider-exhaustion",
        resumeSession: async () => true,
        reenter: async () => true,
        restartCount: () => 0,
        restartBound: () => 3,
        economics: () => ({ prefillCost: null, uniqueProgress: null }),
        recoveryAdmission: "budget-only",
        escalate: () => {},
        seatsForLane: ({ profile }) => [
          {
            seat: "pm",
            provider: "coding-plan",
            model: "coding-plan/claude-opus",
            ...(profile === undefined ? {} : { profile }),
          },
        ],
        seatSubstitute: (request) =>
          request.seat === "pm" && request.provider === "coding-plan"
            ? {
                seat: "pm",
                toProvider: "deepseek",
                toModel: "deepseek/deepseek-reasoner",
                toProfile: "backup",
                cause: request.cause,
              }
            : undefined,
        newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}-unconfirmed`,
        onSeatSwitch: (input) => {
          onSeatSwitchCalls.push(input);
        },
      },
    };
    try {
      const result = await runDispatch(ports);
      expect(result.ok).toBe(true);
      expect(stopCalls.length).toBeGreaterThanOrEqual(1);
      expect(onSeatSwitchCalls).toHaveLength(0);
      expect(spawns).toHaveLength(1);
      expect(resumes).toHaveLength(0);
      expect(parks).toHaveLength(0);
      const lanes = readDispatchLanes(state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.records.some((record) => (record.seatSwitches ?? []).length > 0)).toBe(false);
      const projector = createEventProjector();
      projector.project([]);
      const frames = projector.project(
        lanes.records.map((record, index) => ({
          schemaVersion: "delivery.state.record.v1",
          kind: "dispatch.lane",
          key: "dispatch.lanes:GH-413",
          sequence: index + 1,
          checksum: "",
          payload: record as never,
        })) as readonly StateRecord[],
      );
      expect(
        frames.filter((frame) => frame.topic === "dispatch.attempt" && frame.kind === "switched"),
      ).toHaveLength(0);
    } finally {
      state.dispose();
    }
  }, 30_000);
});
