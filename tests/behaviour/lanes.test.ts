/**
 * TC-LANES-001..006 (GH-237) — the lane view is a pure, bounded fold with a
 * closed state, bounded idle reasons, lease evidence, economics, and truthful
 * degradation; `--watch` is refused and an unreadable store is exit 2.
 */
import { describe, expect, test } from "bun:test";
import {
  createLanesCommandDefinition,
  type LanesCommandRuntime,
} from "../../packages/cli/src/commands/lanes";
import {
  MERGE_HELD_LANDING_RECORD_KIND,
  MERGE_HELD_LANDING_SCHEMA,
  QUEUE_ENTRY_STATES,
  QUEUE_LANE_IDLE_REASONS,
  QUEUE_LANE_STATES,
  QUEUE_LANES_SCHEMA_VERSION,
  type DaemonLaneRecord,
  type QueueLanesData,
} from "../../packages/core/src/contracts/index";
import { foldLanes, renderLanesHuman, selectLane } from "../../packages/core/src/domain/index";
import { computeQueueSchedule } from "../../packages/core/src/domain/queue-precedence";
import { createQueueEdgeHarness, trackingStore } from "../fixtures/queue/cli/harness";
import { laneData, laneFacts } from "../fixtures/queue/lanes/harness";
import { runProgram } from "../fixtures/queue-ready/harness";

const runtime = (
  read: () => ReturnType<LanesCommandRuntime["readLanes"]>,
): LanesCommandRuntime => ({
  readLanes: read,
});

const runLanes = async (
  argv: readonly string[],
  data: QueueLanesData,
): Promise<{ exitCode: number; stdout: string }> =>
  runProgram(argv, {
    commands: { lanes: createLanesCommandDefinition(runtime(() => ({ ok: true, data }))) },
  });

describe("TC-LANES-001 the full lane contract with no fabricated values", () => {
  test("a delivering, a quota-parked, and a failed lane report identity, state, reason, lease, economics, and weight", () => {
    const data = laneData();
    expect(data.schemaVersion).toBe(QUEUE_LANES_SCHEMA_VERSION);
    const delivering = data.lanes.find((lane) => lane.ref === "GH-320");
    expect(delivering).toMatchObject({
      id: "GH-320",
      state: "delivering",
      weightClass: "standard",
      restarts: 1,
      amplification: 2,
    });
    expect(delivering?.lease).toBeDefined();
    expect(delivering?.leaseScope).toBe("repo-exclusive");

    const parked = data.lanes.find((lane) => lane.ref === "GH-321");
    expect(parked?.state).toBe("parked");
    expect(parked?.reason).toBe("parked:provider-quota");
    expect(parked?.amplificationWarning).toBe("economics-underivable");

    const failed = data.lanes.find((lane) => lane.ref === "GH-322");
    expect(failed?.state).toBe("failed");
    expect(failed?.reason).toBe("restart-budget-exhausted");

    for (const lane of data.lanes) {
      expect([
        "delivering",
        "idle-with-reason",
        "parked",
        "merge-ready",
        "in-review",
        "failed",
      ]).toContain(lane.state);
      if (lane.reason !== undefined) {
        expect(lane.reason).toMatch(/^[a-z][a-z0-9:-]*$/);
      }
    }
  });

  test("an underivable restart count and amplification are null with a warning, never zero", () => {
    const data = laneData({
      economics: { "GH-320": { restarts: null, amplification: null } },
    });
    const lane = data.lanes.find((candidate) => candidate.ref === "GH-320");
    expect(lane?.restarts).toBeNull();
    expect(lane?.amplification).toBeNull();
    expect(lane?.amplificationWarning).toBe("economics-underivable");
  });

  test("the fold is pure and leaves the real injected facts and schedule untouched", () => {
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const snapshot = JSON.stringify({ facts: input.facts, schedule, economics: input.economics });
    const data = foldLanes({ schedule, economics: input.economics, degraded: input.degraded });
    expect(data.lanes.length).toBeGreaterThan(0);
    expect(JSON.stringify({ facts: input.facts, schedule, economics: input.economics })).toBe(
      snapshot,
    );
  });
});

describe("TC-LANES-002 show returns one lane and classifies an unobserved ref", () => {
  test("show selects the named lane", async () => {
    const data = laneData();
    const run = await runLanes(["lanes", "show", "GH-320", "--json"], data);
    expect(run.exitCode).toBe(0);
    const envelope = JSON.parse(run.stdout) as { data: QueueLanesData };
    expect(envelope.data.lanes.map((lane) => lane.ref)).toEqual(["GH-320"]);
    expect(selectLane(envelope.data, "GH-320")?.state).toBe("delivering");
  });

  test("an unobserved ref is queue.entry.unobserved at exit 1", async () => {
    const data = laneData();
    const run = await runLanes(["lanes", "show", "GH-999", "--json"], data);
    expect(run.exitCode).toBe(1);
    const envelope = JSON.parse(run.stdout) as { error?: { code?: string }; data?: unknown };
    expect(envelope.error?.code).toBe("queue.entry.unobserved");
    expect(envelope.data).toBeUndefined();
  });
});

describe("TC-LANES-003 restart count and amplification come from economics", () => {
  test("values ride through unchanged and null carries the warning", () => {
    const data = laneData();
    expect(data.lanes.find((lane) => lane.ref === "GH-320")).toMatchObject({
      restarts: 1,
      amplification: 2,
    });
    expect(data.lanes.find((lane) => lane.ref === "GH-321")?.restarts).toBeNull();
  });
});

describe("TC-LANES-004 --watch is refused through fallback.invocation", () => {
  test("no stream is emitted and the remediation hint names the resident daemon story", async () => {
    const data = laneData();
    const run = await runLanes(["lanes", "list", "--watch", "--json"], data);
    expect(run.exitCode).toBe(1);
    const envelope = JSON.parse(run.stdout) as {
      error?: { code?: string; remediationHint?: string; summary?: string };
      data?: unknown;
    };
    expect(envelope.error?.code).toBe("fallback.invocation");
    expect(envelope.error?.remediationHint).toContain("resident daemon (M1-S18)");
    expect(envelope.data).toBeUndefined();
  });
});

describe("TC-LANES-005 unreadable store returns status.collector.lanes.unavailable", () => {
  test("the handler projects exit 2 and never a zero-lane view", async () => {
    const output = await runProgram(["lanes", "list", "--json"], {
      commands: {
        lanes: createLanesCommandDefinition(
          runtime(() => ({
            ok: false,
            code: "status.collector.lanes.unavailable",
            summary: "queue store is unreadable",
          })),
        ),
      },
    });
    expect(output.exitCode).toBe(2);
    const envelope = JSON.parse(output.stdout) as { error?: { code?: string }; data?: unknown };
    expect(envelope.error?.code).toBe("status.collector.lanes.unavailable");
    expect(envelope.data).toBeUndefined();
  });
});

describe("TC-LANES-006 lanes reads are bounded and truthfully empty", () => {
  test("an empty queue is an explicit observed-empty with counts", async () => {
    const data = foldLanes({
      schedule: {
        entries: [],
        nextActions: [],
        findings: [],
        leases: [],
        weights: [],
        parks: [],
        truncated: false,
        evaluatedCandidates: 0,
        deployReads: 0,
      },
      economics: {},
      degraded: ["daemon-unreachable"],
    });
    const run = await runLanes(["lanes", "list", "--json"], data);
    expect(run.exitCode).toBe(0);
    const envelope = JSON.parse(run.stdout) as { data: QueueLanesData };
    expect(envelope.data.counts).toEqual({
      lanes: 0,
      delivering: 0,
      idle: 0,
      parked: 0,
      failed: 0,
      held: 0,
    });
    expect(envelope.data.lanes).toEqual([]);
    expect(envelope.data.degraded).toEqual(["daemon-unreachable"]);
  });
});

describe("TC-SCHED-012 lanes command-level zero-write reads", () => {
  test("lanes list|show perform zero appends, fences, or replacements", async () => {
    let log: { appends: number; replaces: number; fences: number; releases: number } | undefined;
    const harness = createQueueEdgeHarness("lanes-zero-write", {
      wrapStore: (store) => {
        const tracked = trackingStore(store);
        log = tracked.log;
        return tracked.store;
      },
    });
    expect((await harness.run(["queue", "add", "GH-320", "--json"])).exitCode).toBe(0);
    expect(log).toBeDefined();
    if (log === undefined) return;
    log.appends = 0;
    log.replaces = 0;
    log.fences = 0;
    log.releases = 0;
    expect((await harness.run(["lanes", "list", "--json"])).exitCode).toBe(0);
    expect((await harness.run(["lanes", "show", "GH-320", "--json"])).exitCode).toBe(0);
    expect(log).toEqual({ appends: 0, replaces: 0, fences: 0, releases: 0 });
  });
});

describe("GH-238 daemon evidence folded into the unchanged lanes payload", () => {
  test("daemon failed/delivering evidence changes the state without a payload-shape change", () => {
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const baseline = foldLanes({ schedule, economics: input.economics, degraded: input.degraded });
    const daemonLane: DaemonLaneRecord = {
      schema: "delivery.daemon.lane.v1",
      ref: "GH-320",
      state: "failed",
      spawnOrdinal: 1,
      recordedAt: "2026-11-08T10:00:00Z",
    };
    const folded = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      daemonLanes: [daemonLane],
    });
    expect(Object.keys(folded).sort()).toEqual(Object.keys(baseline).sort());
    const lane = folded.lanes.find((candidate) => candidate.ref === "GH-320");
    expect(lane?.state).toBe("failed");
  });
});

/* GH-412 TC-BEHIND-001 — the lanes row carries behind when computable. */
describe("GH-412 the behind join on lanes", () => {
  test("a row carries behind and the human line renders one additive cell", () => {
    const data = foldLanes({
      schedule: {
        entries: [
          {
            ref: "GH-412",
            repository: "github.com/acme/widgets",
            repositoryRoot: "/work/widgets",
            priority: 1,
            edges: [],
            weightClass: "standard",
            rankClass: "new-start",
            state: "ready",
            blocking: [],
            recordedAt: "2026-11-28T09:00:00.000Z",
          } as never,
        ],
        leases: [],
        parks: [],
        findings: [],
        nextActions: [],
        degraded: [],
        truncated: false,
        counts: { entries: 1, ready: 1, delivering: 0, held: 0, notReady: 0, failed: 0 },
      } as never,
      economics: {},
      degraded: [],
      behindByLane: { "github.com/acme/widgets|GH-412": true },
    });
    expect(data.lanes[0]?.behind).toBe(true);
    const human = renderLanesHuman(data);
    expect(human).toContain("behind=true");
  });
});

describe("GH-421 TC-14 switched lane facts on lanes list and show", () => {
  const openSwitch = {
    switchId: "switch-GH-320-pm-1",
    seat: "pm",
    fromProvider: "coding-plan",
    fromModel: "coding-plan/claude-opus",
    fromProfile: "delivery",
    toProvider: "deepseek",
    toModel: "deepseek/deepseek-reasoner",
    toProfile: "backup",
    cause: "peak-window" as const,
    switchedAt: "2026-11-28T09:00:00.000Z",
  };

  const dispatchLane = (seatSwitches: readonly unknown[]) =>
    ({
      schema: "delivery.dispatch.lane.v1",
      ref: "GH-320",
      repository: "github.com/acme/widgets",
      attemptId: "attempt-1",
      sessionId: "ses-1",
      harnessKind: "opencode",
      owner: { processId: 1, startedAt: "2026-11-28T08:00:00.000Z" },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      seats: {
        entries: [
          { agent: "pm", seat: "pm", model: "coding-plan/claude-opus", variable: "AGENT_PM_MODEL" },
        ],
      },
      recordedAt: "2026-11-28T09:00:00.000Z",
      seatSwitches,
    }) as never;

  test("an open switch derives switched true with effective seats and renders on list and show", async () => {
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const baseline = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
    });
    const folded = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      dispatchLanes: [dispatchLane([openSwitch])],
    });
    const lane = folded.lanes.find((candidate) => candidate.ref === "GH-320");
    expect(lane?.switched).toEqual({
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
    const human = renderLanesHuman(folded);
    expect(human).toContain("switched=true");
    expect(human).toContain(
      "switchedSeats=pm:deepseek:deepseek/deepseek-reasoner@backup:substituted=true:bound=coding-plan/coding-plan/claude-opus",
    );
    expect(renderLanesHuman(baseline)).not.toContain("switched=true");

    const shown = await runLanes(["lanes", "show", "GH-320", "--json"], folded);
    expect(shown.exitCode).toBe(0);
    const envelope = JSON.parse(shown.stdout) as { data: QueueLanesData };
    expect(envelope.data.lanes[0]?.switched?.switched).toBe(true);
    const listed = await runLanes(["lanes", "list", "--json"], folded);
    expect(listed.exitCode).toBe(0);
    const listEnvelope = JSON.parse(listed.stdout) as { data: QueueLanesData };
    expect(
      listEnvelope.data.lanes.find((candidate) => candidate.ref === "GH-320")?.switched,
    ).toBeDefined();
  });

  test("the real lanes edge joins the newest dispatch.lane open switch", async () => {
    const harness = createQueueEdgeHarness("lanes-switched-wiring");
    try {
      expect((await harness.run(["queue", "add", "GH-310", "--json"])).exitCode).toBe(0);
      const store = harness.composition.store;
      const fence = store.acquireFence("seed-switched-lane", "GH-310");
      expect(fence.ok).toBe(true);
      if (!fence.ok) return;
      try {
        const appended = store.append(fence.value.handle, {
          kind: "dispatch.lane",
          recordKey: "dispatch.lanes:GH-310",
          payload: {
            schema: "delivery.dispatch.lane.v1",
            ref: "GH-310",
            repository: "github.com/acme/widgets",
            attemptId: "attempt-1",
            sessionId: "ses-1",
            harnessKind: "opencode",
            owner: { processId: 1, startedAt: "2026-11-28T08:00:00.000Z" },
            iterationOrdinal: 1,
            restartsConsumed: 0,
            state: "active",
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
            seatSwitches: [openSwitch],
            recordedAt: "2026-11-28T09:00:00.000Z",
          } as never,
        });
        expect(appended.ok).toBe(true);
      } finally {
        store.releaseFence(fence.value.handle);
      }
      const shown = await harness.run(["lanes", "show", "GH-310", "--json"]);
      expect(shown.exitCode).toBe(0);
      const payload = JSON.parse(shown.stdout) as { data?: QueueLanesData };
      const lane = payload.data?.lanes[0];
      expect(lane?.switched?.switched).toBe(true);
      expect(lane?.switched?.seats[0]).toEqual({
        seat: "pm",
        provider: "deepseek",
        model: "deepseek/deepseek-reasoner",
        profile: "backup",
        substituted: true,
        boundProvider: "coding-plan",
        boundModel: "coding-plan/claude-opus",
      });
    } finally {
      harness.dispose();
    }
  });

  test("a closed switch or no switch omits switched and renders byte-identically", () => {
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const baseline = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
    });
    const closed = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      dispatchLanes: [dispatchLane([{ ...openSwitch, endedAt: "2026-11-28T09:05:00.000Z" }])],
    });
    const lane = closed.lanes.find((candidate) => candidate.ref === "GH-320");
    expect(Object.hasOwn(lane ?? {}, "switched")).toBe(false);
    expect(renderLanesHuman(closed)).toBe(renderLanesHuman(baseline));
  });
});

describe("GH-568 lanes held landing projection", () => {
  const heldRecord = (changeRef: string, overrides: Record<string, unknown> = {}) => ({
    schema: MERGE_HELD_LANDING_SCHEMA,
    changeRef,
    headSha: "d".repeat(40),
    heldSince: "2026-12-16T10:00:00.000Z",
    observedAt: "2026-12-16T10:00:00.000Z",
    ageMs: 60_000,
    budgetSeconds: 1800,
    failingChecks: ["CI / test"],
    failureClass: "systemic",
    classificationBasis: "observed",
    status: "held",
    recordedAt: "2026-12-16T10:00:00.000Z",
    wake: { questionId: "q-held-GH-323-dddddddddddd", wokenAt: "2026-12-16T10:30:00.000Z" },
    ...overrides,
  });

  const scheduleForHeld = () => {
    const input = laneFacts();
    const facts = {
      ...input.facts,
      close: { ...input.facts.close, "GH-323": "merge-ready" as const },
    };
    return { input, schedule: computeQueueSchedule(facts, { next: 20 }) };
  };

  test("overrides merge-ready to held, preserves precedence, counts only held lanes and renders detail", () => {
    const { input, schedule } = scheduleForHeld();
    const baseline = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
    });
    const heldLandings = {
      "GH-320": heldRecord("GH-320"),
      "GH-321": heldRecord("GH-321"),
      "GH-322": heldRecord("GH-322"),
      "GH-323": heldRecord("GH-323"),
    };
    const folded = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      heldLandings,
    });
    const byRef = (ref: string) => folded.lanes.find((lane) => lane.ref === ref);
    expect(byRef("GH-320")?.state).toBe("delivering");
    expect(byRef("GH-321")?.state).toBe("parked");
    expect(byRef("GH-322")?.state).toBe("failed");
    expect(byRef("GH-323")?.state).toBe("held");
    expect(byRef("GH-323")?.held).toMatchObject({
      headSha: "d".repeat(40),
      heldSince: "2026-12-16T10:00:00.000Z",
      ageMs: 60_000,
      budgetSeconds: 1800,
      failingChecks: ["CI / test"],
      failureClass: "systemic",
      wakeQuestionId: "q-held-GH-323-dddddddddddd",
    });
    expect(folded.counts.held).toBe(1);
    expect(renderLanesHuman(folded)).toContain("GH-323 held");
    expect(renderLanesHuman(folded)).toContain("class=systemic");
    expect(renderLanesHuman(baseline)).not.toContain("class=");
    // A cleared record returns the lane to its prior state.
    const cleared = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      heldLandings: { ...heldLandings, "GH-323": heldRecord("GH-323", { status: "cleared" }) },
    });
    expect(cleared.lanes.find((lane) => lane.ref === "GH-323")?.state).toBe("merge-ready");
    expect(cleared.counts.held).toBe(0);
  });

  test("the real lanes edge reads latest held records with live age from the injected clock", async () => {
    const harness = createQueueEdgeHarness("lanes-held-wiring");
    try {
      expect((await harness.run(["queue", "add", "GH-310", "--json"])).exitCode).toBe(0);
      const store = harness.composition.store;
      const fence = store.acquireFence("seed-held-lane", "GH-310");
      expect(fence.ok).toBe(true);
      if (!fence.ok) return;
      try {
        const appended = store.append(fence.value.handle, {
          kind: MERGE_HELD_LANDING_RECORD_KIND,
          recordKey: "merge.held-landing:GH-310",
          workItemRef: "GH-310",
          payload: heldRecord("GH-310", {
            headSha: "f".repeat(40),
            heldSince: "2026-11-07T09:58:00Z",
            ageMs: 0,
          }),
        });
        expect(appended.ok).toBe(true);
      } finally {
        store.releaseFence(fence.value.handle);
      }
      const shown = await harness.run(["lanes", "show", "GH-310", "--json"]);
      expect(shown.exitCode).toBe(0);
      const data = JSON.parse(shown.stdout).data as QueueLanesData;
      const lane = data.lanes[0];
      expect(lane?.state).toBe("held");
      expect(lane?.held?.ageMs).toBe(120_000);
      expect(data.counts.held).toBe(1);
    } finally {
      harness.dispose();
    }
  });

  test("keeps the closed lane vocabulary and queue-entry/lease-held meanings distinct", () => {
    expect([...QUEUE_LANE_STATES]).toContain("held");
    expect(QUEUE_LANE_STATES).toHaveLength(7);
    expect([...QUEUE_ENTRY_STATES]).toContain("held");
    expect([...QUEUE_LANE_IDLE_REASONS]).toContain("lease-held");
  });
});
