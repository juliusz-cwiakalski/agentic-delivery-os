/**
 * TC-PROFILE-022..028, 041, 050, 053 (lifecycle half) — expensive-window parks,
 * switch-not-park, target persistence with latest-wins, exactly-once revert,
 * honest parked decisions, dedupe, and 100-run lifecycle replay.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { createResolvedProviderProbe } from "../../packages/cli/src/edge";
import { runDispatch, type DispatchPorts } from "../../packages/core/src/app/dispatch";
import {
  appendDaemonLane,
  appendDispatchLane,
  readDaemonLanes,
  readDispatchLanes,
  runSupervisionCycle,
} from "../../packages/core/src/app/index";
import type {
  DaemonLaneRecord,
  DispatchLaneRecord,
  DispatchSeatSwitch,
  HarnessEvidence,
  HarnessResult,
  HarnessSessionHandle,
  HarnessSessionPort,
  ProfileSelectionResult,
  QueueParkRecord,
  StateRecord,
} from "../../packages/core/src/contracts/index";
import { DISPATCH_MAX_SEAT_SWITCHES } from "../../packages/core/src/contracts/index";
import { shapeDaemonLane } from "../../packages/core/src/domain/daemon-lane";
import {
  appendBoundedSeatSwitch,
  effectivePeakSeats,
  reconcileSeatSwitches,
} from "../../packages/core/src/domain/daemon-peak-pause";
import { createEventProjector } from "../../packages/core/src/domain/event-projection";
import { classifyHarnessEvidence } from "../../packages/core/src/domain/harness-classify";
import {
  createProfileTargetRecord,
  createProviderFactsProbe,
  evaluateProfileLifecycle,
  persistProfileTarget,
  readProfileTarget,
  selectProfile,
} from "../../packages/core/src/provider/index";
import {
  clearParkRecord,
  createParkRecord,
  parkView,
} from "../../packages/core/src/provider/parks";
import { evaluatePeakWindow } from "../../packages/core/src/provider/peak";
import { lifecycleChain, peakWindow } from "../fixtures/provider/profile/lifecycle/fixtures";
import {
  available,
  exhausted,
  mixedChain,
  peak,
} from "../fixtures/provider/profile/selection/fixtures";
import { readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE, createDispatchState } from "../fixtures/dispatch/harness";
import { atUtcHour, SINGLE_WINDOW_RULES } from "../fixtures/provider/profile/gh413-rules";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const NOW = 1_700_000_000_000;
const roots: string[] = [];

afterEach(() => {
  for (const root of roots) removeRoot(root);
  roots.length = 0;
});

const selectionOf = (
  facts: Readonly<Record<string, ReturnType<typeof available>>>,
): ProfileSelectionResult =>
  selectProfile({
    profiles: lifecycleChain(),
    probe: createProviderFactsProbe(facts),
    nowMs: NOW,
  });

const storeFor = () => {
  const root = makeTempRoot("profile-lifecycle");
  roots.push(root);
  const identity = makeIdentity(root);
  return openStore(identity).store;
};

describe("TC-PROFILE-022/023 expensive window parks with cause and absolute expiry", () => {
  test("an in-window provider parks with a closed cause and an absolute expiry", () => {
    const inside = Date.UTC(2026, 10, 7, 7, 0, 0);
    const condition = evaluatePeakWindow(peakWindow(), inside);
    expect(condition.status).toBe("parked");
    if (condition.status !== "parked") return;
    const park = createParkRecord({
      subjectKind: "provider",
      subjectName: "coding-plan",
      cause: condition.kind,
      conditions: [condition.kind],
      createdAtMs: inside,
      expiresAtMs: condition.expiresAtMs,
      evidence: condition.evidence,
    });
    expect(park.cause).toBe("peak-window");
    expect(park.expiresAtMs).toBeGreaterThan(inside);
    expect(park.state).toBe("active");
  }, 30_000);

  test("profiles using the parked provider are ineligible with the park named as blocker", () => {
    const result = selectionOf({ "coding-plan": peak("coding-plan"), deepseek: available() });
    if (!result.ok) throw new Error("selection failed");
    expect(result.decision.profile).toBe("deepseek");
    const mixed = result.decision.eligibility[0];
    expect(mixed?.verdict).toBe("ineligible");
    expect(mixed?.blockers.some((blocker) => blocker.value === "peak-window")).toBe(true);
  }, 30_000);

  test("the window clears exactly at its end with no timer", () => {
    const beforeEnd = Date.UTC(2026, 10, 7, 9, 59, 59);
    const atEnd = Date.UTC(2026, 10, 7, 10, 0, 0);
    expect(evaluatePeakWindow(peakWindow(), beforeEnd).status).toBe("parked");
    expect(evaluatePeakWindow(peakWindow(), atEnd).status).toBe("clear");
  }, 30_000);
});

describe("TC-PROFILE-024/025 switch-not-park and persisted target stability", () => {
  test("exhaustion switches to the next eligible profile and records the revert condition", () => {
    const selection = selectionOf({
      "coding-plan": exhausted("coding-plan"),
      deepseek: available(),
    });
    const outcome = evaluateProfileLifecycle({
      profiles: lifecycleChain(),
      selection,
      persisted: createProfileTargetRecord({
        targetProfile: "mixed",
        reason: "selection",
        nowMs: NOW,
      }),
      nowMs: NOW,
      providerName: "coding-plan",
    });
    expect(outcome.append).toBe(true);
    expect(outcome.target?.targetProfile).toBe("deepseek");
    expect(outcome.target?.reason).toBe("switch");
    expect(outcome.target?.previousProfile).toBe("mixed");
    expect(outcome.target?.revertCondition).toBe("quota-exhausted");
    const switched = outcome.events.find((event) => event.code === "profile.switched");
    expect(switched?.evidence.previousProfile).toBe("mixed");
    expect(switched?.evidence.newProfile).toBe("deepseek");
    expect(switched?.evidence.revertCondition).toBe("quota-exhausted");
  }, 30_000);

  test("an unchanged target stabilises across resolves with no append noise", () => {
    const selection = selectionOf({
      "coding-plan": exhausted("coding-plan"),
      deepseek: available(),
    });
    const persisted = createProfileTargetRecord({
      targetProfile: "deepseek",
      reason: "switch",
      revertCondition: "quota-exhausted",
      nowMs: NOW,
    });
    for (let index = 0; index < 3; index += 1) {
      const outcome = evaluateProfileLifecycle({
        profiles: lifecycleChain(),
        selection,
        persisted,
        nowMs: NOW,
      });
      expect(outcome.append).toBe(false);
      expect(outcome.target).toBeUndefined();
      expect(outcome.events.some((event) => event.code === "profile.switched")).toBe(false);
    }
  }, 30_000);

  test("a changed target appends exactly one new record and latest wins", () => {
    const store = storeFor();
    const first = persistProfileTarget({
      store,
      fenceToken: "fence-1",
      record: createProfileTargetRecord({
        targetProfile: "deepseek",
        reason: "switch",
        previousProfile: "mixed",
        revertCondition: "quota-exhausted",
        nowMs: NOW,
      }),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.appended).toBe(true);
    const readFirst = readProfileTarget(store);
    expect(readFirst.ok && readFirst.value?.targetProfile).toBe("deepseek");
    const duplicate = persistProfileTarget({
      store,
      fenceToken: "fence-2",
      record: createProfileTargetRecord({
        targetProfile: "deepseek",
        reason: "switch",
        nowMs: NOW,
      }),
    });
    expect(duplicate.ok && duplicate.value.appended).toBe(false);
    const changed = persistProfileTarget({
      store,
      fenceToken: "fence-3",
      record: createProfileTargetRecord({ targetProfile: "mixed", reason: "revert", nowMs: NOW }),
    });
    expect(changed.ok && changed.value.appended).toBe(true);
    const readLatest = readProfileTarget(store);
    expect(readLatest.ok && readLatest.value?.targetProfile).toBe("mixed");
  }, 30_000);
});

describe("TC-PROFILE-026/028 revert-on-recovery, dedupe and flap stabilization", () => {
  const switchRecord = () =>
    createProfileTargetRecord({
      targetProfile: "deepseek",
      reason: "switch",
      previousProfile: "mixed",
      revertCondition: "quota-exhausted",
      nowMs: NOW,
    });

  test("recovery reverts the target exactly once per episode", () => {
    const recovered = selectionOf({ "coding-plan": available(), deepseek: available() });
    const outcome = evaluateProfileLifecycle({
      profiles: lifecycleChain(),
      selection: recovered,
      persisted: switchRecord(),
      nowMs: NOW,
      providerName: "coding-plan",
    });
    expect(outcome.append).toBe(true);
    expect(outcome.target?.targetProfile).toBe("mixed");
    expect(outcome.target?.reason).toBe("revert");
    expect(outcome.events.filter((event) => event.code === "profile.reverted")).toHaveLength(1);
    const revertedEvent = outcome.events.find((event) => event.code === "profile.reverted");
    expect(revertedEvent?.evidence.providerName).toBe("coding-plan");

    const persisted = createProfileTargetRecord({
      targetProfile: "mixed",
      reason: "revert",
      previousProfile: "deepseek",
      nowMs: NOW,
    });
    const stable = evaluateProfileLifecycle({
      profiles: lifecycleChain(),
      selection: recovered,
      persisted,
      nowMs: NOW,
    });
    expect(stable.append).toBe(false);
    expect(stable.events.some((event) => event.code === "profile.reverted")).toBe(false);
  }, 30_000);

  test("a new episode can record a new revert", () => {
    const exhaustedSelection = selectionOf({
      "coding-plan": exhausted("coding-plan"),
      deepseek: available(),
    });
    const switched = evaluateProfileLifecycle({
      profiles: lifecycleChain(),
      selection: exhaustedSelection,
      persisted: createProfileTargetRecord({
        targetProfile: "mixed",
        reason: "revert",
        nowMs: NOW,
      }),
      nowMs: NOW,
    });
    expect(switched.target?.reason).toBe("switch");
    const recovered = selectionOf({ "coding-plan": available(), deepseek: available() });
    const reverted = evaluateProfileLifecycle({
      profiles: lifecycleChain(),
      selection: recovered,
      persisted: switched.target,
      nowMs: NOW,
    });
    expect(reverted.target?.reason).toBe("revert");
  }, 30_000);
});

describe("TC-PROFILE-027 nothing eligible yields an honest parked decision", () => {
  test("the decision is classified with the full eligibility list and no target", () => {
    const selection = selectionOf({
      "coding-plan": exhausted("coding-plan"),
      deepseek: exhausted("deepseek"),
    });
    expect(selection.ok).toBe(false);
    const outcome = evaluateProfileLifecycle({
      profiles: lifecycleChain(),
      selection,
      persisted: createProfileTargetRecord({
        targetProfile: "mixed",
        reason: "selection",
        nowMs: NOW,
      }),
      nowMs: NOW,
    });
    expect(outcome.append).toBe(false);
    expect(outcome.target).toBeUndefined();
    if (selection.ok) return;
    expect(selection.code).toBe("provider.profile.unavailable");
    expect(selection.eligibility).toHaveLength(2);
    expect(outcome.events.some((event) => event.code === "profile.ineligible")).toBe(true);
  }, 30_000);
});

describe("TC-PROFILE-041 target-profile record is additive and latest-wins", () => {
  test("the record carries its own schema id, store key, reason, and revert condition", () => {
    const record = createProfileTargetRecord({
      targetProfile: "deepseek",
      reason: "switch",
      previousProfile: "mixed",
      revertCondition: "quota-exhausted",
      nowMs: NOW,
    });
    expect(record.schemaVersion).toBe("delivery.provider.profile-target.v1");
    expect(record.targetProfile).toBe("deepseek");
    expect(record.reason).toBe("switch");
    expect(record.revertCondition).toBe("quota-exhausted");
  }, 30_000);
});

describe("TC-PROFILE-053 lifecycle replay", () => {
  test("100 identical lifecycle passes produce identical outcomes", () => {
    const selection = selectionOf({
      "coding-plan": exhausted("coding-plan"),
      deepseek: available(),
    });
    const persisted = createProfileTargetRecord({
      targetProfile: "mixed",
      reason: "selection",
      nowMs: NOW,
    });
    const run = () =>
      JSON.stringify(
        evaluateProfileLifecycle({
          profiles: lifecycleChain(),
          selection,
          persisted,
          nowMs: NOW,
          providerName: "coding-plan",
        }),
      );
    const expected = run();
    for (let index = 0; index < 100; index += 1) expect(run()).toBe(expected);
  }, 30_000);
});

/* ------------------------------------------------------------------------- *
 * GH-377 — exact expiry, cleared condition, and never-parked equivalence.
 * ------------------------------------------------------------------------- */

const parkEntries = {
  "coding-plan": { name: "coding-plan", class: "subscription" as const, enabled: true },
  deepseek: { name: "deepseek", class: "pay-per-token" as const, enabled: true },
};

const quotaPark = (expiresAtMs: number) =>
  createParkRecord({
    subjectKind: "provider",
    subjectName: "coding-plan",
    cause: "quota-exhausted",
    conditions: ["quota-exhausted"],
    createdAtMs: NOW - 1_000,
    expiresAtMs,
    evidence: {},
  });

describe("GH-377 TC-PROFILE-076 the park is inactive at exactly its expiry", () => {
  test("T-1 active, T expired, T+1 expired; the decision follows the read-time rule", () => {
    const expiresAt = NOW;
    const record = quotaPark(expiresAt);
    const verdictAt = (instant: number) =>
      createResolvedProviderProbe(parkEntries, instant, undefined, {
        parks: { ok: true, value: [parkView(record, instant)] },
      });
    expect(verdictAt(expiresAt - 1).probe("coding-plan")).toMatchObject({
      available: false,
      condition: "quota-exhausted",
    });
    expect(verdictAt(expiresAt).probe("coding-plan")).toMatchObject({
      available: true,
      condition: "clear",
    });
    expect(verdictAt(expiresAt + 1).probe("coding-plan")).toMatchObject({
      available: true,
      condition: "clear",
    });

    const expired = selectProfile({
      profiles: mixedChain(),
      probe: verdictAt(expiresAt),
      nowMs: expiresAt,
    });
    if (!expired.ok) throw new Error("expired selection failed");
    expect(expired.decision.profile).toBe("mixed");
    expect(expired.decision.seatModels.pm).toBe("claude-opus");
  }, 30_000);
});

describe("GH-377 TC-PROFILE-077 a cleared condition restores the profile before expiry", () => {
  test("the cleared generation wins while its expiry is still in the future", () => {
    const active = quotaPark(NOW + 3_600_000);
    const before = createResolvedProviderProbe(parkEntries, NOW, undefined, {
      parks: { ok: true, value: [parkView(active, NOW)] },
    });
    expect(before.probe("coding-plan")).toMatchObject({
      available: false,
      condition: "quota-exhausted",
    });

    const cleared = clearParkRecord(active, NOW);
    const after = createResolvedProviderProbe(parkEntries, NOW, undefined, {
      parks: { ok: true, value: [parkView(cleared, NOW)] },
    });
    expect(after.probe("coding-plan")).toMatchObject({ available: true, condition: "clear" });
    const selection = selectProfile({ profiles: mixedChain(), probe: after, nowMs: NOW });
    if (!selection.ok) throw new Error("cleared selection failed");
    expect(selection.decision.profile).toBe("mixed");
    expect(selection.decision.seatModels.pm).toBe("claude-opus");
  }, 30_000);
});

describe("GH-377 TC-PROFILE-078 a never-parked state yields the identical decision", () => {
  test("an expired park and an absent park produce the same selection", () => {
    const expired = createResolvedProviderProbe(parkEntries, NOW, undefined, {
      parks: { ok: true, value: [parkView(quotaPark(NOW), NOW)] },
    });
    const never = createResolvedProviderProbe(parkEntries, NOW, undefined, {
      parks: { ok: true, value: [] },
    });
    const expiredSelection = selectProfile({ profiles: mixedChain(), probe: expired, nowMs: NOW });
    const neverSelection = selectProfile({ profiles: mixedChain(), probe: never, nowMs: NOW });
    expect(JSON.stringify(expiredSelection)).toBe(JSON.stringify(neverSelection));
  }, 30_000);
});

/* ------------------------------------------------------------------------- *
 * GH-421 TC-07 — return between sessions, bounded lane records, pre-change
 * absence.
 * ------------------------------------------------------------------------- */

const switchEntry = (
  ordinal: number,
  overrides: Partial<DispatchSeatSwitch> = {},
): DispatchSeatSwitch => ({
  switchId: `switch-GH-413-pm-${String(ordinal)}`,
  seat: "pm",
  fromProvider: "coding-plan",
  fromModel: "coding-plan/claude-opus",
  fromProfile: "delivery",
  toProvider: "deepseek",
  toModel: "deepseek/deepseek-reasoner",
  toProfile: "backup",
  cause: "peak-window",
  switchedAt: "2026-11-12T06:00:00.000Z",
  ...overrides,
});

const dispatchSwitchRecord = (
  ref: string,
  seatSwitches: readonly DispatchSeatSwitch[],
  recordedAt = "2026-11-12T06:00:00.000Z",
): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref,
  repository: "github.com/owner/repo",
  attemptId: "attempt-gh421",
  sessionId: "session-GH-421",
  harnessKind: "opencode",
  owner: { processId: 4242, startedAt: "2026-11-12T05:59:30.000Z" },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  providerProfile: "delivery",
  baseRef: "feat/GH-421/lane-survives-provider-exhaustion",
  seatSwitches,
  recordedAt,
});

const laneFramesOf = (
  records: readonly DispatchLaneRecord[],
  ref: string,
): ReturnType<ReturnType<typeof createEventProjector>["project"]> => {
  const projector = createEventProjector();
  projector.project([]);
  return projector.project(
    records.map((record, index) => ({
      schemaVersion: "delivery.state.record.v1",
      kind: "dispatch.lane",
      key: `dispatch.lanes:${ref}`,
      sequence: index + 1,
      checksum: "",
      payload: record as never,
    })) as readonly StateRecord[],
  );
};

describe("GH-421 TC-07 return between sessions and bounded lane records", () => {
  test("return closes endedAt only between sessions when the bound provider is available again, with no switch event", () => {
    const open = switchEntry(1);
    const lane = { ref: "GH-413", providerProfile: "delivery", seatSwitches: [open] };
    const rulesFor = (profile: string) =>
      profile === "delivery" ? SINGLE_WINDOW_RULES : undefined;
    // Inside the window the seat stays switched (never mid-session return).
    const inside = reconcileSeatSwitches({
      lane,
      rulesFor,
      nowMs: atUtcHour(7),
      nowIso: () => "2026-11-12T07:00:00.000Z",
      availabilityFor: () => true,
    });
    expect(inside).toBe(lane.seatSwitches);
    expect(inside[0]?.endedAt).toBeUndefined();
    // After the window but while the bound provider is still unavailable the
    // switch stays open as declared.
    const stillUnavailable = reconcileSeatSwitches({
      lane,
      rulesFor,
      nowMs: Date.parse("2026-11-12T10:30:00.000Z"),
      nowIso: () => "2026-11-12T10:30:00.000Z",
      availabilityFor: () => false,
    });
    expect(stillUnavailable).toBe(lane.seatSwitches);
    expect(stillUnavailable[0]?.endedAt).toBeUndefined();
    // At a session boundary after the window with the provider available, the
    // switch closes endedAt and the original entry stays unchanged.
    const closed = reconcileSeatSwitches({
      lane,
      rulesFor,
      nowMs: Date.parse("2026-11-12T10:30:00.000Z"),
      nowIso: () => "2026-11-12T10:30:00.000Z",
      availabilityFor: () => true,
    });
    expect(closed).toHaveLength(1);
    expect(closed[0]).toEqual({ ...open, endedAt: "2026-11-12T10:30:00.000Z" });
    expect(open.endedAt).toBeUndefined();
    // The closing record adds no switched frame: the one switch id was already
    // observed when the switch landed.
    const projector = createEventProjector();
    projector.project([]);
    const before = projector.project([
      {
        schemaVersion: "delivery.state.record.v1",
        kind: "dispatch.lane",
        key: "dispatch.lanes:GH-413",
        sequence: 1,
        checksum: "",
        payload: dispatchSwitchRecord("GH-413", [open]) as never,
      },
    ]);
    expect(
      before.filter((frame) => frame.topic === "dispatch.attempt" && frame.kind === "switched"),
    ).toHaveLength(1);
    const after = projector.project([
      {
        schemaVersion: "delivery.state.record.v1",
        kind: "dispatch.lane",
        key: "dispatch.lanes:GH-413",
        sequence: 1,
        checksum: "",
        payload: dispatchSwitchRecord("GH-413", [open]) as never,
      },
      {
        schemaVersion: "delivery.state.record.v1",
        kind: "dispatch.lane",
        key: "dispatch.lanes:GH-413",
        sequence: 2,
        checksum: "",
        payload: dispatchSwitchRecord("GH-413", closed, "2026-11-12T10:30:00.000Z") as never,
      },
    ]);
    expect(
      after.filter((frame) => frame.topic === "dispatch.attempt" && frame.kind === "switched"),
    ).toEqual([]);
    expect(after).toEqual([]);
  }, 30_000);

  test("the daemon lane stays switched mid-session and reconciles endedAt only at the next spawn boundary", async () => {
    const root = makeTempRoot("gh421-daemon-return");
    const { store, fenceToken } = openStore(makeIdentity(root));
    const open = switchEntry(1);
    const seeded = shapeDaemonLane({
      ref: "GH-921",
      state: "delivering",
      harnessKind: "opencode",
      sessionId: "session-921",
      spawnOrdinal: 1,
      providerProfile: "delivery",
      seatSwitches: [open],
      recordedAt: "2026-11-12T06:00:00.000Z",
    });
    expect(appendDaemonLane(store, fenceToken, seeded).ok).toBe(true);
    let nowMs = Date.parse("2026-11-12T10:30:00.000Z");
    const peakPause = {
      parkedRefs: () => [],
      rulesFor: (profile: string) => (profile === "delivery" ? SINGLE_WINDOW_RULES : undefined),
      nowMs: () => nowMs,
      nowIso: () => new Date(nowMs).toISOString(),
      stop: async () => "preserved" as const,
      appendPark: () => true,
      newEpisodeId: () => "episode-daemon-1",
      availabilityFor: () => true,
      seatsForProfile: () => [
        { seat: "pm", provider: "coding-plan", model: "coding-plan/claude-opus" },
      ],
    };
    const portsBase = {
      executor: {
        availability: () => ({ available: true }),
        start: async () => ({
          sessionId: "session-921",
          harnessKind: "opencode" as const,
        }),
        observe: async () => ({ observable: true, progress: "progressing", done: false }),
        collect: async () => ({ ok: true }),
        resume: async () => true,
      },
      nextAction: () => undefined,
      claim: () => ({ ok: true, leaseId: "lease" }),
      release: () => true,
      nowIso: () => new Date(nowMs).toISOString(),
      peakPause,
    };
    try {
      // A mid-session cycle observes the delivering lane and does not close.
      await runSupervisionCycle({ store, fenceToken, ports: portsBase });
      const mid = readDaemonLanes(store);
      expect(mid.ok).toBe(true);
      if (!mid.ok) return;
      expect(mid.records.at(-1)?.seatSwitches?.[0]?.endedAt).toBeUndefined();
      // The next spawn boundary reconciles: endedAt closes on the new record.
      await runSupervisionCycle({
        store,
        fenceToken,
        ports: {
          ...portsBase,
          nextAction: () => ({
            ref: "GH-921",
            repository: "github.com/owner/repo",
            weightClass: "standard",
          }),
        },
      });
      const after = readDaemonLanes(store);
      expect(after.ok).toBe(true);
      if (!after.ok) return;
      const latest = after.records.at(-1);
      expect(latest?.state).toBe("delivering");
      expect(latest?.seatSwitches).toHaveLength(1);
      expect(latest?.seatSwitches?.[0]).toEqual({
        ...open,
        endedAt: "2026-11-12T10:30:00.000Z",
      });
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the bounded cap keeps the 8 most recent switches on daemon and dispatch lane records", async () => {
    // Pure append cap: 9 entries keep the newest 8 and a duplicate is a no-op.
    let list: readonly DispatchSeatSwitch[] = [];
    for (let ordinal = 1; ordinal <= 9; ordinal += 1) {
      list = appendBoundedSeatSwitch(list, switchEntry(ordinal));
    }
    expect(list).toHaveLength(DISPATCH_MAX_SEAT_SWITCHES);
    expect(list.map((entry) => entry.switchId)).toEqual(
      [2, 3, 4, 5, 6, 7, 8, 9].map((ordinal) => `switch-GH-413-pm-${String(ordinal)}`),
    );
    expect(appendBoundedSeatSwitch(list, switchEntry(9))).toBe(list);

    // Daemon lane record: seeded with 8 closed switches; one new switch lands.
    const daemonRoot = makeTempRoot("gh421-daemon-cap");
    const daemonStore = openStore(makeIdentity(daemonRoot));
    const daemonNow = atUtcHour(7);
    const closedEight = [1, 2, 3, 4, 5, 6, 7, 8].map((ordinal) =>
      switchEntry(ordinal, { endedAt: "2026-11-12T06:30:00.000Z" }),
    );
    const seededDaemon = shapeDaemonLane({
      ref: "GH-922",
      state: "delivering",
      harnessKind: "opencode",
      sessionId: "session-922",
      spawnOrdinal: 1,
      providerProfile: "delivery",
      seatSwitches: closedEight,
      recordedAt: "2026-11-12T06:30:00.000Z",
    });
    expect(appendDaemonLane(daemonStore.store, daemonStore.fenceToken, seededDaemon).ok).toBe(true);
    const daemonStops: string[] = [];
    try {
      const daemonCapResult = await runSupervisionCycle({
        store: daemonStore.store,
        fenceToken: daemonStore.fenceToken,
        ports: {
          executor: {
            availability: () => ({ available: true }),
            start: async () => undefined,
            observe: async () => ({ observable: true, progress: "progressing", done: false }),
            collect: async () => ({ ok: true }),
            resume: async () => true,
          },
          nextAction: () => undefined,
          claim: () => ({ ok: true, leaseId: "lease" }),
          release: () => true,
          nowIso: () => new Date(daemonNow).toISOString(),
          peakPause: {
            parkedRefs: () => [],
            rulesFor: (profile) => (profile === "delivery" ? SINGLE_WINDOW_RULES : undefined),
            nowMs: () => daemonNow,
            nowIso: () => new Date(daemonNow).toISOString(),
            stop: async (input) => {
              daemonStops.push(input.ref);
              return "preserved";
            },
            appendPark: () => true,
            newEpisodeId: () => "episode-daemon-cap",
            seatsForProfile: () => [
              { seat: "pm", provider: "coding-plan", model: "coding-plan/claude-opus" },
            ],
            seatSubstitute: () => ({
              seat: "pm",
              toProvider: "deepseek",
              toModel: "deepseek/deepseek-reasoner",
              toProfile: "backup",
              cause: "peak-window",
            }),
            newSwitchId: ({ seat }) => `switch-GH-413-${seat}-9`,
          },
        },
      });
      expect(daemonCapResult.mode).toBe("idle");
      expect(daemonStops).toEqual(["GH-922"]);
      const daemonLanes = readDaemonLanes(daemonStore.store);
      expect(daemonLanes.ok).toBe(true);
      if (!daemonLanes.ok) return;
      const daemonLatest = daemonLanes.records.at(-1);
      expect(daemonLatest?.seatSwitches).toHaveLength(DISPATCH_MAX_SEAT_SWITCHES);
      expect(daemonLatest?.seatSwitches?.map((entry) => entry.switchId)).toEqual([
        "switch-GH-413-pm-2",
        "switch-GH-413-pm-3",
        "switch-GH-413-pm-4",
        "switch-GH-413-pm-5",
        "switch-GH-413-pm-6",
        "switch-GH-413-pm-7",
        "switch-GH-413-pm-8",
        "switch-GH-413-pm-9",
      ]);
    } finally {
      removeRoot(daemonRoot);
    }

    // Dispatch lane record: seeded with 8 closed switches; one new switch lands
    // at the window opening and the record still carries only the newest 8.
    const dispatchState = createDispatchState("gh421-dispatch-cap");
    const seededDispatch = appendDispatchLane(
      dispatchState.store,
      dispatchState.fenceToken,
      dispatchSwitchRecord("GH-413", closedEight, "2026-11-12T06:30:00.000Z"),
    );
    expect(seededDispatch.ok).toBe(true);
    let dispatchNow = Date.parse("2026-11-12T05:59:30.000Z");
    let resolveDispatchCollect: (() => void) | undefined;
    let dispatchCollectAuto = false;
    const dispatchStops: Array<{ readonly graceMs: number }> = [];
    const handle: HarnessSessionHandle = {
      harnessKind: "opencode",
      sessionId: "session-923",
      treeRoot: "/tmp/session-923",
      workItemRef: "GH-413",
    };
    const dispatchHarness: HarnessSessionPort = {
      spawn: async () => ({ ok: true, value: handle }),
      deliver: async () => ({ ok: true, value: handle }),
      resume: async (input) => ({ ok: true, value: input.handle }),
      collect: async (): Promise<HarnessResult<HarnessEvidence>> => {
        if (dispatchCollectAuto) return { ok: true, value: COMPLETED_EVIDENCE };
        return new Promise((resolve) => {
          resolveDispatchCollect = () => resolve({ ok: true, value: COMPLETED_EVIDENCE });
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
              observedAt: new Date(dispatchNow).toISOString(),
            },
            {
              kind: "process",
              status: "sourced",
              value: 1,
              observedAt: new Date(dispatchNow).toISOString(),
            },
          ],
        },
      }),
      listSessions: async () => ({ ok: true, value: { handles: [handle] } }),
    };
    const dispatchPorts: DispatchPorts = {
      store: dispatchState.store,
      fenceToken: dispatchState.fenceToken,
      harness: dispatchHarness,
      harnessKind: "opencode",
      descriptor: { kind: "host", workDirectory: dispatchState.root, environment: [] },
      prompt: "deliver GH-413",
      ref: "GH-413",
      evidenceClass: "pilot",
      repository: "github.com/owner/repo",
      handoverState: "dual-run",
      nowIso: () => new Date(dispatchNow).toISOString(),
      newAttemptId: () => "attempt-gh421-cap",
      newDivergenceId: () => "DIV-gh421-cap",
      readTruth: async () => readsFrom(),
      claimLease: () => ({ ok: true, leaseId: "lease-gh421-cap" }),
      releaseLease: () => true,
      phaseLedger: { completed: 3, total: 9, variant: "full" },
      laneOwner: { processId: 4242, startedAt: "2026-11-12T05:59:30.000Z" },
      harnessBinding: { agent: "pm", seat: "pm", resolvedModel: "coding-plan/claude-opus" },
      nominate: () => ({ ok: true, profile: "delivery" }),
      livenessIntervalMs: 30_000,
      leaseTtlMs: 90_000,
      killGraceMs: 20_000,
      waitForCadence: (cadenceMs) => {
        let cancelled = false;
        const promise = Promise.resolve().then(() => {
          if (!cancelled) dispatchNow += cadenceMs;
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
        parks: () => [],
        recoverParks: () => ({ ok: true }),
        unexpiredStandingPark: () => undefined,
        stop: async ({ graceMs }) => {
          dispatchStops.push({ graceMs });
          dispatchCollectAuto = true;
          const resolve = resolveDispatchCollect;
          resolveDispatchCollect = undefined;
          resolve?.();
          return "preserved";
        },
        appendPark: (record: QueueParkRecord) => {
          void record;
          return true;
        },
        appendRecovery: () => true,
        holdActive: () => false,
        newEpisodeId: () => "episode-dispatch-cap",
        branch: () => "feat/GH-421/lane-survives-provider-exhaustion",
        resumeSession: async () => true,
        reenter: async () => true,
        restartCount: () => 0,
        restartBound: () => 3,
        economics: () => ({ prefillCost: null, uniqueProgress: null }),
        recoveryAdmission: "budget-only",
        escalate: () => {},
        seatsForLane: () => [
          {
            seat: "pm",
            provider: "coding-plan",
            model: "coding-plan/claude-opus",
            profile: "delivery",
          },
        ],
        seatSubstitute: () => ({
          seat: "pm",
          toProvider: "deepseek",
          toModel: "deepseek/deepseek-reasoner",
          toProfile: "backup",
          cause: "peak-window",
        }),
        newSwitchId: ({ seat }) => `switch-GH-413-${seat}-9`,
      },
    };
    try {
      const result = await runDispatch(dispatchPorts);
      expect(result.ok).toBe(true);
      expect(dispatchStops).toHaveLength(1);
      const dispatchLanes = readDispatchLanes(dispatchState.store);
      expect(dispatchLanes.ok).toBe(true);
      if (!dispatchLanes.ok) return;
      const latest = dispatchLanes.records.at(-1);
      expect(latest?.seatSwitches).toHaveLength(DISPATCH_MAX_SEAT_SWITCHES);
      expect(latest?.seatSwitches?.map((entry) => entry.switchId)).toEqual([
        "switch-GH-413-pm-2",
        "switch-GH-413-pm-3",
        "switch-GH-413-pm-4",
        "switch-GH-413-pm-5",
        "switch-GH-413-pm-6",
        "switch-GH-413-pm-7",
        "switch-GH-413-pm-8",
        "switch-GH-413-pm-9",
      ]);
    } finally {
      dispatchState.dispose();
    }
  }, 30_000);

  test("pre-change lane records omit seatSwitches and project no switched frame", () => {
    const preChangeDaemon: DaemonLaneRecord = shapeDaemonLane({
      ref: "GH-924",
      state: "delivering",
      harnessKind: "opencode",
      sessionId: "session-924",
      spawnOrdinal: 1,
      providerProfile: "delivery",
      recordedAt: "2026-11-12T06:00:00.000Z",
    });
    expect(Object.hasOwn(preChangeDaemon, "seatSwitches")).toBe(false);
    // The effective seat view reads a pre-change lane without switches as its
    // bound seats (substituted false).
    const seats = effectivePeakSeats({
      ref: "GH-924",
      providerProfile: "delivery",
      seats: [{ seat: "pm", provider: "coding-plan", model: "coding-plan/claude-opus" }],
    });
    expect(seats).toEqual([
      {
        seat: "pm",
        provider: "coding-plan",
        model: "coding-plan/claude-opus",
        substituted: false,
      },
    ]);
    // A pre-change dispatch lane record (no seatSwitches) emits nothing.
    const preChange: DispatchLaneRecord = dispatchSwitchRecord("GH-925", []);
    const { seatSwitches: _omitted, ...withoutSwitches } = preChange;
    void _omitted;
    const frames = laneFramesOf([withoutSwitches as DispatchLaneRecord], "GH-925");
    expect(
      frames.filter((frame) => frame.topic === "dispatch.attempt" && frame.kind === "switched"),
    ).toEqual([]);
    expect(frames).toEqual([]);
  }, 30_000);
});
