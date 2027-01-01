/**
 * TC-BOARD-006 — the lane section is the active-lane view with the recorded
 * holder and a total phase classification (AC-F1-1, DM-4, DM-9, DEC-7, DEC-15).
 */
import { describe, expect, test } from "bun:test";
import { createBehindClosures } from "../../packages/cli/src/production-behind";
import { newestDispatchLaneWorktreePaths } from "../../packages/core/src/app/dispatch-lane-view";
import {
  createProviderObservationRecord,
  persistProviderObservation,
} from "../../packages/core/src/provider/index";
import {
  appendDispatchLane,
  appendDispatchLaneSync,
  readDispatchLaneSyncs,
} from "../../packages/core/src/app/dispatch-ledger";
import { queueLeaseRecordKey } from "../../packages/core/src/app/queue";
import {
  BOARD_LANE_PHASE_UNKNOWN_REASONS,
  type DispatchLaneRecord,
  MERGE_HELD_LANDING_RECORD_KIND,
  MERGE_HELD_LANDING_SCHEMA,
  OWNER_GATE_SLA_POLICY,
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_LEASE_SCHEMA,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  foldLanes,
  renderLanesHuman,
  type QueueLanesData,
} from "../../packages/core/src/domain/index";
import { computeQueueSchedule } from "../../packages/core/src/domain/queue-precedence";
import { type QueueParkCause, type QueueParkRecord } from "../../packages/core/src/contracts/index";
import { boardData, boardLanes, createBoardHarness } from "../fixtures/board/harness";
import {
  BOARD_REPOSITORY,
  deliveringLane,
  failedLane,
  heldLanding,
  idleLane,
} from "../fixtures/board/sections";
import { createSelectionHarness } from "../fixtures/board/selection";
import { upToDateRecord } from "../fixtures/dispatch/lane-sync-record";
import { makeAuditStore } from "../fixtures/state/harness";
import { makeFacts, REPO_A } from "../fixtures/queue/schedule/harness";
import { QUOTA_PARKED, laneData } from "../fixtures/queue/lanes/harness";

describe("TC-BOARD-006 active lanes and phase", () => {
  test("carries repository, ref, laneId and state for the active subset", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          asks: [],
          parks: [],
          lanes: [deliveringLane(), failedLane()],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const lanes = boardLanes(run);
      expect(lanes.map((lane) => lane.state)).toEqual(["delivering", "failed"]);
      for (const lane of lanes) {
        expect(lane.repository).toBe(BOARD_REPOSITORY);
        expect(typeof lane.ref).toBe("string");
        expect(typeof lane.laneId).toBe("string");
      }
    } finally {
      board.cleanup();
    }
  }, 30_000);

  test("the holder and lease id are the recorded values, never inferred", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          asks: [],
          parks: [],
          lanes: [deliveringLane(), failedLane()],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const [delivering, failed] = boardLanes(run);
      expect(delivering?.holder).toBe("principal-a");
      expect(delivering?.leaseId).toBe("lease-GH-3001");
      expect(failed?.holder).toBeNull();
      expect(Object.hasOwn(failed ?? {}, "leaseId")).toBe(false);
    } finally {
      board.cleanup();
    }
  }, 30_000);

  test("the phase classification is total and closed", async () => {
    const cells = [
      { lane: deliveringLane({ phase: "delivery" }), phase: "delivery", reason: undefined },
      {
        lane: failedLane({ phase: null, phaseUnknownReason: "phase-unrecorded" }),
        phase: null,
        reason: "phase-unrecorded",
      },
      {
        lane: idleLane({ phase: null, phaseUnknownReason: "phases-complete" }),
        phase: null,
        reason: "phases-complete",
      },
    ] as const;
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          asks: [],
          parks: [],
          lanes: cells.map((cell) => cell.lane),
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const lanes = boardLanes(run);
      for (const [index, cell] of cells.entries()) {
        const lane = lanes[index];
        expect(lane?.phase).toBe(cell.phase);
        expect(Object.hasOwn(lane ?? {}, "phaseUnknownReason")).toBe(cell.phase === null);
        if (cell.reason !== undefined) expect(lane?.phaseUnknownReason).toBe(cell.reason);
      }
      expect([...BOARD_LANE_PHASE_UNKNOWN_REASONS]).toEqual([
        "phase-unrecorded",
        "phases-complete",
      ]);
    } finally {
      board.cleanup();
    }
  }, 30_000);
});

/**
 * TC-SURFACES-002 (GH-404 F-7, AC-F7-1, DM-1) — the board's lane rows carry
 * the lane's worktree path through the ref-keyed join (the newest
 * dispatch.lane record per ref), contributing to existing rows only; a
 * context-less lane renders exactly as today (DEC-8).
 */
import { projectBoard } from "../../packages/core/src/domain/owner-gate-sla";

const laneRecord = (worktreePath?: string): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref: "GH-3001",
  repository: BOARD_REPOSITORY,
  attemptId: "attempt-404",
  sessionId: "session-404",
  harnessKind: "opencode",
  owner: { processId: 4242, startedAt: "2026-11-25T12:00:00.000Z" },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  recordedAt: "2026-11-25T12:00:00.000Z",
  ...(worktreePath === undefined ? {} : { worktreePath }),
});

describe("TC-SURFACES-002 the board lane rows carry the worktree path", () => {
  test("the ref-keyed join contributes the path to the existing row", () => {
    const board = projectBoard({
      audience: "owner",
      scope: { kind: "workspace" },
      selection: { repositories: [], refs: [] },
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          decisions: [],
          asks: [],
          actions: [],
          parks: [],
          lanes: [deliveringLane()],
        },
      ],
      omittedRepositories: 0,
      ownerHold: { active: false },
      policy: OWNER_GATE_SLA_POLICY,
      nowMs: 0,
      nowIso: "2026-11-25T12:00:00.000Z",
      dispatchWorktreePaths: newestDispatchLaneWorktreePaths([
        laneRecord("/repos/checkout-GH-3001"),
      ]),
    });
    expect(board.data.lanes[0]?.ref).toBe("GH-3001");
    expect(board.data.lanes[0]?.worktreePath).toBe("/repos/checkout-GH-3001");
  }, 30_000);

  test("a context-less lane renders exactly as today (no path, no new rows)", () => {
    const board = projectBoard({
      audience: "owner",
      scope: { kind: "workspace" },
      selection: { repositories: [], refs: [] },
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          decisions: [],
          asks: [],
          actions: [],
          parks: [],
          lanes: [deliveringLane()],
        },
      ],
      omittedRepositories: 0,
      ownerHold: { active: false },
      policy: OWNER_GATE_SLA_POLICY,
      nowMs: 0,
      nowIso: "2026-11-25T12:00:00.000Z",
      dispatchWorktreePaths: newestDispatchLaneWorktreePaths([laneRecord()]),
    });
    expect(board.data.lanes[0]?.worktreePath).toBeUndefined();
    expect(board.data.lanes).toHaveLength(1);
  }, 30_000);
});

describe("GH-421 TC-13 switched lane facts on the board", () => {
  const switchedFact = {
    switched: true as const,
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
  };

  test("a BoardLaneFact carrying switched projects and renders the marker and seats", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          asks: [],
          parks: [],
          lanes: [deliveringLane({ switched: switchedFact }), failedLane()],
        },
      ],
    });
    try {
      const jsonRun = await board.run([], { json: true });
      const lanes = boardLanes(jsonRun);
      expect(lanes[0]?.switched).toEqual(switchedFact);
      expect(Object.hasOwn(lanes[1] ?? {}, "switched")).toBe(false);
      const humanRun = await board.run([], { json: false });
      expect(humanRun.stdout).toContain("switched=true");
      expect(humanRun.stdout).toContain(
        "switchedSeats=pm:deepseek:deepseek/deepseek-reasoner@backup:substituted=true:bound=coding-plan/coding-plan/claude-opus",
      );
      expect(humanRun.stdout).toContain("bound=coding-plan/coding-plan/claude-opus");
      const failedLines = humanRun.stdout.split("\n").filter((line) => line.includes("GH-3002"));
      expect(failedLines).toHaveLength(1);
      expect(failedLines[0]).not.toContain("switched=true");
    } finally {
      board.cleanup();
    }
  }, 30_000);

  test("the real board edge joins the newest dispatch.lane open switch", async () => {
    const harness = createSelectionHarness({
      label: "gh421-board-switched",
      repositories: [{ cloneKey: "beta" }],
      invokingKey: "beta",
    });
    try {
      const store = harness.storeFor("beta");
      seedProject(store, "beta", BETA_BASE);
      const appended = appendDispatchLane(store, "seed-lane-switched-beta", {
        ...laneAt("beta"),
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
        seatSwitches: [
          {
            switchId: "switch-GH-500-pm-1",
            seat: "pm",
            fromProvider: "coding-plan",
            fromModel: "coding-plan/claude-opus",
            fromProfile: "delivery",
            toProvider: "deepseek",
            toModel: "deepseek/deepseek-reasoner",
            toProfile: "backup",
            cause: "peak-window",
            switchedAt: "2026-11-06T12:00:00.000Z",
          },
        ],
      });
      expect(appended.ok).toBe(true);
      const run = await harness.run(["board", "--project", "beta"]);
      expect(run.exitCode).toBe(0);
      const lanes = run.data?.lanes as readonly Record<string, unknown>[] | undefined;
      expect(lanes?.[0]?.ref).toBe(BEHIND_REF);
      expect(lanes?.[0]?.switched).toEqual({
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
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a lane without a switch omits the switched fact (pre-change byte identity)", async () => {
    const board = projectBoard({
      audience: "owner",
      scope: { kind: "workspace" },
      selection: { repositories: [], refs: [] },
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          decisions: [],
          asks: [],
          actions: [],
          parks: [],
          lanes: [deliveringLane()],
        },
      ],
      omittedRepositories: 0,
      ownerHold: { active: false },
      policy: OWNER_GATE_SLA_POLICY,
      nowMs: 0,
      nowIso: "2026-11-25T12:00:00.000Z",
    });
    expect(Object.hasOwn(board.data.lanes[0] ?? {}, "switched")).toBe(false);
  }, 30_000);
});

const boardObservationSummary = {
  providerName: "zai-coding-plan",
  observedAtMs: Date.parse("2026-11-06T11:58:00Z"),
  observedAt: "2026-11-06T11:58:00.000Z",
  ageSeconds: 120,
  maxAgeSeconds: 900,
  condition: "clear" as const,
  limits: [
    { type: "TOKENS_LIMIT", percentage: 84, resetEpochMs: Date.parse("2026-11-06T18:00:00Z") },
  ],
  source: "watch-normalized",
};

describe("GH-420 board lane provider profile and observation evidence", () => {
  test("a BoardLaneFact carrying providerProfile and providerObservation projects and renders bounded lines", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          asks: [],
          parks: [],
          lanes: [
            deliveringLane({
              providerProfile: "delivery",
              providerObservation: boardObservationSummary,
            }),
            failedLane(),
          ],
        },
      ],
    });
    try {
      const jsonRun = await board.run([], { json: true });
      const lanes = boardLanes(jsonRun);
      expect(lanes[0]?.providerProfile).toBe("delivery");
      expect(lanes[0]?.providerObservation).toEqual(boardObservationSummary);
      expect(Object.hasOwn(lanes[1] ?? {}, "providerProfile")).toBe(false);
      expect(Object.hasOwn(lanes[1] ?? {}, "providerObservation")).toBe(false);
      const humanRun = await board.run([], { json: false });
      expect(humanRun.stdout).toContain("providerProfile=delivery");
      expect(humanRun.stdout).toContain("provider=zai-coding-plan");
      expect(humanRun.stdout).toContain("providerAge=120s/900s");
      expect(humanRun.stdout).toContain("providerCondition=clear");
      expect(humanRun.stdout).toContain(
        `providerLimits=TOKENS_LIMIT:84%@${String(Date.parse("2026-11-06T18:00:00Z"))}`,
      );
      // The pre-change lane renders unchanged without provider cells.
      const failedLines = humanRun.stdout.split("\n").filter((line) => line.includes("GH-3002"));
      expect(failedLines).toHaveLength(1);
      expect(failedLines[0]).not.toContain("providerProfile=");
    } finally {
      board.cleanup();
    }
  }, 30_000);

  test("a pre-change lane projection stays byte-identical with no provider fields", () => {
    const board = projectBoard({
      audience: "owner",
      scope: { kind: "workspace" },
      selection: { repositories: [], refs: [] },
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          decisions: [],
          asks: [],
          actions: [],
          parks: [],
          lanes: [deliveringLane()],
        },
      ],
      omittedRepositories: 0,
      ownerHold: { active: false },
      policy: OWNER_GATE_SLA_POLICY,
      nowMs: 0,
      nowIso: "2026-11-25T12:00:00.000Z",
    });
    expect(Object.hasOwn(board.data.lanes[0] ?? {}, "providerProfile")).toBe(false);
    expect(Object.hasOwn(board.data.lanes[0] ?? {}, "providerObservation")).toBe(false);
  }, 30_000);

  test("the real board edge joins by ref from the newest lane record and latest observation ledger", async () => {
    const harness = createSelectionHarness({
      label: "gh420-board-provider",
      repositories: [{ cloneKey: "beta" }],
      invokingKey: "beta",
    });
    try {
      const store = harness.storeFor("beta");
      seedProject(store, "beta", BETA_BASE);
      const newestLane = appendDispatchLane(store, `seed-lane-provider-beta`, {
        ...laneAt("beta"),
        providerProfile: "delivery",
      });
      expect(newestLane.ok).toBe(true);
      const observations = [
        createProviderObservationRecord({
          providerName: "zai-coding-plan",
          observedAtMs: Date.parse("2026-11-06T11:57:00Z"),
          source: "watch-normalized",
          condition: "quota-headroom",
          limits: [
            {
              type: "TOKENS_LIMIT",
              percentage: 95,
              resetEpochMs: Date.parse("2026-11-06T18:00:00Z"),
            },
          ],
        }),
        createProviderObservationRecord({
          providerName: "zai-coding-plan",
          observedAtMs: Date.parse("2026-11-06T11:58:00Z"),
          source: "watch-normalized",
          condition: "clear",
          limits: [
            {
              type: "TOKENS_LIMIT",
              percentage: 84,
              resetEpochMs: Date.parse("2026-11-06T18:00:00Z"),
            },
          ],
        }),
      ];
      for (const [index, record] of observations.entries()) {
        const persisted = persistProviderObservation({
          store,
          fenceToken: `seed-observation-${String(index)}`,
          record,
        });
        expect(persisted.ok).toBe(true);
      }
      const run = await harness.run(["board", "--project", "beta"]);
      expect(run.exitCode).toBe(0);
      const lanes = run.data?.lanes as readonly Record<string, unknown>[] | undefined;
      expect(lanes?.[0]?.ref).toBe(BEHIND_REF);
      expect(lanes?.[0]?.providerProfile).toBe("delivery");
      expect(lanes?.[0]?.providerObservation).toEqual({
        providerName: "zai-coding-plan",
        observedAtMs: Date.parse("2026-11-06T11:58:00Z"),
        observedAt: "2026-11-06T11:58:00.000Z",
        ageSeconds: 120,
        maxAgeSeconds: 900,
        condition: "clear",
        limits: [
          {
            type: "TOKENS_LIMIT",
            percentage: 84,
            resetEpochMs: Date.parse("2026-11-06T18:00:00Z"),
          },
        ],
        source: "watch-normalized",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-412 TC-BEHIND-001 the behind join on board", () => {
  test("a lane row carries behind and the human line renders one additive cell", async () => {
    const lane = deliveringLane();
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          asks: [],
          parks: [],
          lanes: [lane],
        },
      ],
      behindByLane: { [`${BOARD_REPOSITORY}|${lane.ref}`]: true },
    });
    try {
      const jsonRun = await board.run([], { json: true });
      const lanes = boardLanes(jsonRun);
      expect(lanes[0]?.behind).toBe(true);
      const humanRun = await board.run([], { json: false });
      expect(humanRun.stdout).toContain("behind=true");
    } finally {
      board.cleanup();
    }
  }, 30_000);
});

/**
 * F-1/R59: the board's behind join reads the lane-sync family from the listed
 * project's own store. These arms run the real `createBoardCommandRuntime` over
 * two checkouts with per-repository stores, so a join that reads the invoking
 * store is visible as the wrong `behind` value and as an extra family read.
 */
const BEHIND_REF = "GH-500";
const ALPHA_BASE = "a".repeat(40);
const BETA_BASE = "b".repeat(40);

const laneAt = (repository: string): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref: BEHIND_REF,
  repository,
  attemptId: `attempt-${repository}`,
  sessionId: `session-${repository}`,
  harnessKind: "opencode",
  owner: { processId: 1, startedAt: "2026-11-06T12:00:00.000Z" },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  worktreePath: `/work/${repository}-${BEHIND_REF}`,
  baseRef: "main-tools",
  recordedAt: "2026-11-06T12:00:00.000Z",
});

const seedProject = (store: StateStorePort, repository: string, baseHead: string): void => {
  const lane = appendDispatchLane(store, `seed-lane-${repository}`, laneAt(repository));
  if (!lane.ok) throw new Error(`lane seed failed: ${lane.code}`);
  const sync = appendDispatchLaneSync(
    store,
    `seed-sync-${repository}`,
    upToDateRecord({ ref: BEHIND_REF, repository, baseHead }),
  );
  if (!sync.ok) throw new Error(`sync seed failed: ${sync.code}`);
  const acquired = store.acquireFence(`seed-lease-${repository}`);
  if (!acquired.ok) throw new Error("lease fence failed");
  try {
    const appended = store.append(acquired.value.handle, {
      kind: QUEUE_LEASE_RECORD_KIND,
      recordKey: queueLeaseRecordKey(repository),
      payload: {
        schema: QUEUE_LEASE_SCHEMA,
        leaseId: `${repository}#${BEHIND_REF}@2026-11-06T12:00:00.000Z`,
        scope: "worktree",
        repository,
        holder: "dispatch",
        ref: BEHIND_REF,
        runner: "dispatch",
        weightClass: "standard",
        operation: "acquired",
        acquiredAt: "2026-11-06T12:00:00.000Z",
        heartbeatAt: "2026-11-06T12:00:00.000Z",
        ttlMs: 90_000,
        recordedAt: "2026-11-06T12:00:00.000Z",
      } as never,
    });
    if (!appended.ok) throw new Error(`lease seed failed: ${appended.error.code}`);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

describe("GH-412 F-1 the board join reads each project's own store", () => {
  test("`board --project beta` renders beta's own behind, not the invoking store's", async () => {
    const unused = makeAuditStore("gh412-board-behind-closure");
    const familyReads: StateStorePort[] = [];
    const closures = createBehindClosures({
      store: unused.store,
      readLaneSyncs: (store) => {
        familyReads.push(store);
        return readDispatchLaneSyncs(store);
      },
      // Beta's own base head is contained (behind false); the invoking alpha
      // store's base head is not (behind true), so a wrong store flips the row.
      seamFor: () => ({
        readBaseHead: async () => undefined,
        isContained: async ({ sha }) => sha === BETA_BASE,
      }),
    });
    const harness = createSelectionHarness({
      label: "gh412-board-behind",
      repositories: [{ cloneKey: "alpha" }, { cloneKey: "beta" }],
      invokingKey: "alpha",
      behindByLane: closures.board,
    });
    try {
      seedProject(harness.storeFor("alpha"), "alpha", ALPHA_BASE);
      seedProject(harness.storeFor("beta"), "beta", BETA_BASE);

      familyReads.length = 0;
      const project = await harness.run(["board", "--project", "beta"]);
      expect(project.exitCode).toBe(0);
      const lanes = project.data?.lanes as readonly Record<string, unknown>[] | undefined;
      expect(lanes?.[0]?.ref).toBe(BEHIND_REF);
      expect(lanes?.[0]?.behind).toBe(false);
      expect(familyReads).toHaveLength(1);
      expect(familyReads[0]).toBe(harness.storeFor("beta"));
      expect(familyReads.includes(harness.storeFor("alpha"))).toBe(false);

      familyReads.length = 0;
      const all = await harness.run(["board", "--all"]);
      expect(all.exitCode).toBe(0);
      const allLanes = all.data?.lanes as readonly Record<string, unknown>[] | undefined;
      expect(allLanes?.find((lane) => lane.repository === "alpha")?.behind).toBe(true);
      expect(allLanes?.find((lane) => lane.repository === "beta")?.behind).toBe(false);
      // One family read per listed project store, never an extra invoking read.
      expect(familyReads).toHaveLength(2);
      expect(familyReads.filter((store) => store === harness.storeFor("alpha"))).toHaveLength(1);
      expect(familyReads.filter((store) => store === harness.storeFor("beta"))).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the board takes no family read for a project whose lanes have no worktree path", async () => {
    const unused = makeAuditStore("gh412-board-behind-no-path");
    const familyReads: StateStorePort[] = [];
    const closures = createBehindClosures({
      store: unused.store,
      readLaneSyncs: (store) => {
        familyReads.push(store);
        return readDispatchLaneSyncs(store);
      },
      seamFor: () => ({ readBaseHead: async () => undefined, isContained: async () => true }),
    });
    const harness = createSelectionHarness({
      label: "gh412-board-behind-no-path",
      repositories: [{ cloneKey: "beta" }],
      invokingKey: "beta",
      behindByLane: closures.board,
    });
    try {
      const lane = laneAt("beta");
      const appended = appendDispatchLane(harness.storeFor("beta"), "seed-no-path", {
        ...lane,
        worktreePath: undefined,
      });
      expect(appended.ok).toBe(true);
      familyReads.length = 0;
      const run = await harness.run(["board"]);
      expect(run.exitCode).toBe(0);
      expect(familyReads).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-568 board HELD section", () => {
  test("renders HELD immediately after LANES with live age, class and checks", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [deliveringLane()],
          asks: [],
          parks: [],
          heldLandings: [heldLanding({ heldSince: "2026-11-06T11:58:00Z", ageMs: 999 })],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      expect(run.exitCode).toBe(0);
      const data = boardData(run);
      const rows = (data?.held ?? []) as readonly Record<string, unknown>[];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        repository: BOARD_REPOSITORY,
        ref: "GH-3001",
        state: "held",
        headSha: "c".repeat(40),
        heldSince: "2026-11-06T11:58:00Z",
        ageMs: 120_000,
        budgetSeconds: 1800,
        failingChecks: ["CI / test"],
        failureClass: "own",
      });
      expect((data?.omittedBySection as Record<string, number> | undefined)?.held).toBe(0);
      const human = await board.run([], { json: false });
      const lines = human.stdout.trimEnd().split("\n");
      const labels = lines
        .filter((line) => /^(LANES|HELD|GATES|ASKS|ACTIONS|PARKED)/u.test(line))
        .map((line) => line.split(" ")[0]);
      expect(labels).toEqual(["LANES", "HELD", "GATES", "ASKS", "ACTIONS", "PARKED"]);
      expect(human.stdout).toContain("GH-3001");
      expect(human.stdout).toContain("state=held");
      expect(human.stdout).toContain("class=own");
    } finally {
      board.cleanup();
    }
  }, 30_000);

  test("cleared or absent held records yield no row and no held write", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [],
          heldLandings: [
            heldLanding({
              ref: "GH-3010",
              changeRef: "GH-3010",
              status: "cleared",
              state: undefined,
            }),
          ],
        },
      ],
      throwOnMutation: true,
    });
    try {
      const run = await board.run([], { json: true });
      expect(run.exitCode).toBe(0);
      expect((boardData(run)?.held ?? []) as readonly unknown[]).toEqual([]);
      expect((boardData(run)?.omittedBySection as Record<string, number> | undefined)?.held).toBe(
        0,
      );
      expect(board.recorder.calls).toEqual([]);
    } finally {
      board.cleanup();
    }
  }, 30_000);

  test("the real board edge reads held landings from the listed project's own store", async () => {
    const harness = createSelectionHarness({
      label: "gh568-board-held",
      repositories: [{ cloneKey: "beta" }],
      invokingKey: "beta",
    });
    try {
      const store = harness.storeFor("beta");
      const fence = store.acquireFence("seed-held-beta", "GH-3100");
      expect(fence.ok).toBe(true);
      if (!fence.ok) return;
      try {
        const appended = store.append(fence.value.handle, {
          kind: MERGE_HELD_LANDING_RECORD_KIND,
          recordKey: "merge.held-landing:GH-3100",
          workItemRef: "GH-3100",
          payload: {
            schema: MERGE_HELD_LANDING_SCHEMA,
            changeRef: "GH-3100",
            headSha: "e".repeat(40),
            heldSince: "2026-11-06T11:58:00Z",
            observedAt: "2026-11-06T11:58:00Z",
            ageMs: 0,
            budgetSeconds: 1800,
            failingChecks: ["CI / test"],
            failureClass: "systemic",
            classificationBasis: "observed",
            status: "held",
            recordedAt: "2026-11-06T11:58:00Z",
          },
        });
        expect(appended.ok).toBe(true);
      } finally {
        store.releaseFence(fence.value.handle);
      }
      const run = await harness.run(["board", "--project", "beta"]);
      expect(run.exitCode).toBe(0);
      const held = (run.data?.held ?? []) as readonly Record<string, unknown>[];
      expect(held).toHaveLength(1);
      expect(held[0]).toMatchObject({
        repository: "beta",
        ref: "GH-3100",
        state: "held",
        ageMs: 120_000,
        failureClass: "systemic",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-557 the lanes open-pause fact and parked time", () => {
  const NOW_MS = Date.parse("2027-01-05T03:30:00.000Z");
  const START = "2027-01-05T03:00:00.000Z";
  const UNTIL = "2027-01-05T04:00:00.000Z";

  const parkRecord = (
    ref: string,
    cause: QueueParkCause,
    overrides: Partial<QueueParkRecord> = {},
  ): QueueParkRecord => ({
    schema: "delivery.queue.park.v1",
    ref,
    repository: REPO_A,
    cause,
    conditionType: "provider-window",
    condition:
      cause === "owner-hold"
        ? { type: "preemption" }
        : { type: "provider-window", expiresAt: UNTIL },
    recheckMs: 60_000,
    evaluatedAt: START,
    recoveryState: "parked",
    recordedAt: START,
    stoppedAt: START,
    preservation: "preserved",
    episodeId: `pause-${cause}-${ref}-e1`,
    ...overrides,
  });

  const dataFor = (
    ref: string,
    cause: QueueParkCause,
    overrides: Partial<QueueParkRecord> = {},
  ): QueueLanesData => {
    const facts = makeFacts(
      [
        {
          ref,
          repository: REPO_A,
          priority: 1,
          park: { state: "active", cause, recheckMs: 60_000 },
        },
      ],
      { parkRecords: [parkRecord(ref, cause, overrides)] },
    );
    const schedule = computeQueueSchedule(facts, { next: 20 });
    return foldLanes({ schedule, economics: {}, degraded: [], nowMs: NOW_MS });
  };

  test("a maintenance park renders the delivered parked reason with the open-pause fact and parked time", () => {
    const data = dataFor("GH-5590", "maintenance");
    const lane = data.lanes.find((row) => row.ref === "GH-5590");
    expect(lane?.state).toBe("parked");
    expect(lane?.reason).toBe("parked:maintenance");
    expect(lane?.openPause).toEqual({
      cause: "maintenance",
      startedAt: START,
      until: UNTIL,
    });
    expect(lane?.parkedMs).toBe(30 * 60 * 1000);
  }, 30_000);

  test("an owner-hold park carries the fact with an honest absent end", () => {
    const data = dataFor("GH-5601", "owner-hold");
    const lane = data.lanes.find((row) => row.ref === "GH-5601");
    expect(lane?.reason).toBe("parked:owner-hold");
    expect(lane?.openPause).toEqual({ cause: "owner-hold", startedAt: START });
    expect(Object.hasOwn(lane?.openPause ?? {}, "until")).toBe(false);
    expect(lane?.parkedMs).toBe(30 * 60 * 1000);
  }, 30_000);

  test("the delivered peak-window row is untouched: no park records, no fact, byte-identical", () => {
    const data = laneData();
    const parked = data.lanes.find((row) => row.ref === QUOTA_PARKED);
    expect(parked?.reason).toBe("parked:provider-quota");
    expect(parked?.openPause).toBeUndefined();
    expect(parked?.parkedMs).toBeUndefined();
  }, 30_000);

  test("the human row renders the pause beside the delivered columns", () => {
    const data = dataFor("GH-5590", "maintenance");
    const text = renderLanesHuman(data);
    const row = text.split("\n").find((line) => line.startsWith("GH-5590"));
    expect(row).toContain("parked:maintenance");
    expect(row).toContain(`openPause=maintenance@${START}`);
    expect(row).toContain(`until=${UNTIL}`);
    expect(row).toContain(`parkedMs=${String(30 * 60 * 1000)}`);
  }, 30_000);
});
