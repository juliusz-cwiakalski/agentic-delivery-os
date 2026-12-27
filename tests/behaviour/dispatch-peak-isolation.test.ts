/**
 * TC-PEAK-022 — per-profile isolation: only the lane nominated to the profile
 * whose window is open parks and resumes (GH-413 F-11, F-2, AC-F11-2), and the
 * park-edge stop never leaves its own lane: a shared server that sits in lane
 * A's detached group survives, no sibling session is signalled, and a clean
 * group still gets the delivered group signal (GH-495 AC-04, DEC-04).
 */
import { describe, expect, test } from "bun:test";
import { createOpencodeSession } from "../../packages/adapters/src/harness/index";
import type {
  DispatchCadenceWait,
  DispatchPeakWatchPorts,
} from "../../packages/core/src/app/dispatch";
import type {
  HarnessMode,
  HarnessSessionHandle,
  HarnessSessionPort,
  QueueParkPreservation,
} from "../../packages/core/src/contracts/index";
import {
  createCommandScenario,
  createPeakFixture,
  createPeakScenario,
  readsFrom,
} from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";
import {
  assembleLiveness,
  classifier,
  createFakeCredentialPort,
  createFakeStreamStarter,
  declaredBuildEnvironment,
  FIXED_NOW,
  HARNESS_COMMAND,
  LIST_ARGS,
  RESUME_ARGS,
  SPAWN_ARGS,
} from "../fixtures/harness/harness-io";
import { atUtcHour, RULES_BY_PROFILE } from "../fixtures/provider/profile/gh413-rules";

describe("TC-PEAK-022 only the open-window profile parks", () => {
  test("the open-window lane parks and the no-window lane keeps running", async () => {
    const open = createPeakScenario({
      label: "gh413-isolation-open",
      startMs: atUtcHour(7),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
    });
    const closed = createPeakScenario({
      label: "gh413-isolation-closed",
      startMs: atUtcHour(7),
      rules: { ...RULES_BY_PROFILE },
      nomination: "no-window-profile",
    });
    try {
      const openRun = await open.scenario.invoke(["dispatch", "GH-413", "--json"]);
      const closedRun = await closed.scenario.invoke(["dispatch", "GH-414", "--json"]);
      expect(openRun.exit).toBe(0);
      expect(closedRun.exit).toBe(0);
      expect(open.peak.parks.filter((park) => park.cause === "peak-window")).toHaveLength(2);
      expect(closed.peak.stopCalls).toHaveLength(0);
      expect(closed.peak.parks).toHaveLength(0);
      expect(open.peak.resumed()).toBe(1);
      expect(closed.peak.resumed()).toBe(0);
    } finally {
      open.scenario.dispose();
      closed.scenario.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 AC-04 — the park-edge stop stays inside its own lane               */
/* ------------------------------------------------------------------------- */

type SignalRecord = {
  readonly kind: "group" | "pid";
  readonly pid: number;
  readonly signal: "SIGTERM" | "SIGKILL";
};

type ProcessRow = {
  readonly pid: number;
  readonly argv: readonly string[];
  readonly pgid: number;
  live: boolean;
};

/** The real argv shape of a lane's default-mode session. */
const sessionArgv = (sessionId: string, title: string): readonly string[] => [
  "opencode",
  "--standalone",
  "run",
  "--format",
  "json",
  "--session",
  sessionId,
  "--title",
  title,
];

/** The real argv shape of a shared harness server (managed service or api). */
const serverArgv = (verb: string): readonly string[] => ["opencode", "service", verb];

/**
 * The seeded host table for the incident shape: lane A's session and its
 * non-server child, one shared server inside A's own detached group, and lane
 * B's session in its own group.
 */
const seededRows = (options: { readonly serverInAGroup: boolean }): ProcessRow[] => [
  { pid: 900, argv: sessionArgv("session-1", "ticket-GH-239"), pgid: 900, live: true },
  { pid: 901, argv: ["opencode", "bash", "-lc", "sleep 600"], pgid: 900, live: true },
  ...(options.serverInAGroup
    ? [{ pid: 950, argv: serverArgv("start"), pgid: 900, live: true }]
    : []),
  { pid: 910, argv: sessionArgv("session-b", "ticket-GH-414"), pgid: 910, live: true },
  { pid: 911, argv: ["opencode", "bash", "-lc", "sleep 700"], pgid: 910, live: true },
];

/**
 * The injected tree seam over the seeded table: every signal the park stop
 * issues is recorded as an exact-pid or a group signal. The decision (which one)
 * is the adapter's, which is what the case pins.
 */
const createTree = (rows: ProcessRow[], signals: SignalRecord[]) => ({
  list: () => rows.filter((row) => row.live),
  signalTree: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    const group = rows.filter((row) => row.live && row.pgid === pid);
    if (group.length === 0) return false;
    for (const member of group) {
      signals.push({ kind: "group", pid: member.pid, signal });
      member.live = false;
    }
    return true;
  },
  signalPid: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    const target = rows.find((row) => row.pid === pid && row.live);
    if (target === undefined) return false;
    signals.push({ kind: "pid", pid, signal });
    target.live = false;
    return true;
  },
  signalGroup: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    const group = rows.filter((row) => row.live && row.pgid === pid);
    if (group.length === 0) return false;
    for (const member of group) {
      signals.push({ kind: "group", pid: member.pid, signal });
      member.live = false;
    }
    return true;
  },
});

/** The terminate-only adapter over the injected tree seam. */
const terminator = (
  tree: ReturnType<typeof createTree>,
  mode?: HarnessMode,
): HarnessSessionPort => {
  const fake = createFakeStreamStarter({ lines: [], autoEnd: true, result: { status: 0 } });
  return createOpencodeSession({
    command: HARNESS_COMMAND,
    runner: async () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
    starter: fake.starter,
    buildEnvironment: declaredBuildEnvironment(createFakeCredentialPort()),
    classify: classifier,
    assembleLiveness,
    now: () => FIXED_NOW,
    spawnArgs: SPAWN_ARGS,
    resumeArgs: RESUME_ARGS,
    listArgs: LIST_ARGS,
    ...(mode === undefined ? {} : { mode }),
    terminateTree: tree,
    terminateWait: async () => {},
  });
};

type StopCall = {
  readonly handle?: HarnessSessionHandle;
  readonly graceMs: number;
};

/** The composed park-edge stop: the adapter's terminate behind the peak port. */
const stopThrough = (
  port: HarnessSessionPort,
  calls: StopCall[],
): DispatchPeakWatchPorts["stop"] => {
  return async ({ handle, graceMs }) => {
    calls.push(handle === undefined ? { graceMs } : { handle, graceMs });
    const terminate = port.terminate;
    if (handle === undefined || terminate === undefined) {
      return { confirmed: false } as const;
    }
    const terminated = await terminate({ handle, graceMs });
    if (!terminated.ok || !terminated.value.terminated) {
      return { confirmed: false } as const;
    }
    const preservation: QueueParkPreservation = terminated.value.escalated
      ? "session-state-not-preserved"
      : "preserved";
    return preservation;
  };
};

/**
 * One peak scenario with the park-edge stop bound to the real adapter. The
 * delivered `createPeakScenario` fixes the fixture stop, so the composition
 * below is the fixture's own, with one substitution: the stop port.
 */
const createLaneScenario = (input: {
  readonly label: string;
  readonly nomination: string;
  readonly stop: DispatchPeakWatchPorts["stop"];
}) => {
  const fixture = createPeakFixture({
    startMs: atUtcHour(7),
    rules: { ...RULES_BY_PROFILE },
  });
  let notifyStopped = (): void => {};
  const peak: DispatchPeakWatchPorts = {
    ...fixture.peak,
    stop: async (stopInput) => {
      const result = await input.stop(stopInput);
      // The delivered fixture's stop resolves the scripted collection; this
      // composition substitutes the stop port, so the same wake-up is issued
      // here only for a confirmed stop.
      if (typeof result === "string") notifyStopped();
      return result;
    },
  };
  const scenario = createCommandScenario({
    label: input.label,
    evidence: COMPLETED_EVIDENCE,
    reads: readsFrom(),
    laneOwner: { processId: process.pid, startedAt: new Date(atUtcHour(7)).toISOString() },
    nowIso: fixture.clock.iso,
    livenessIntervalMs: 30_000,
    leaseTtlMs: 90_000,
    collectAfterPolls: 2,
    livenessOf: (poll) => ({
      readings: [
        {
          kind: "session-traffic",
          status: "sourced",
          value: poll,
          observedAt: fixture.clock.iso(),
        },
        { kind: "process", status: "sourced", value: poll, observedAt: fixture.clock.iso() },
      ],
    }),
    nominate: () => ({ ok: true, profile: input.nomination }),
    peak,
    waitForCadence: fixture.waitForCadence as (ms: number) => DispatchCadenceWait,
  });
  notifyStopped = () => scenario.scripted.finishCollect();
  return { peak: fixture, scenario };
};

describe("TC-PEAK-022b the park-edge stop stays inside lane A", () => {
  test("a group that holds the shared server is narrowed to A's session and its non-server members", async () => {
    const rows = seededRows({ serverInAGroup: true });
    const signals: SignalRecord[] = [];
    const tree = createTree(rows, signals);
    const port = terminator(tree, "per-invocation-private-server");
    const stopCalls: StopCall[] = [];
    const laneA = createLaneScenario({
      label: "gh495-isolation-server-group",
      nomination: "delivery",
      stop: stopThrough(port, stopCalls),
    });
    const laneB = createPeakScenario({
      label: "gh495-isolation-no-window",
      startMs: atUtcHour(7),
      rules: { ...RULES_BY_PROFILE },
      nomination: "no-window-profile",
    });
    try {
      const runA = await laneA.scenario.invoke(["dispatch", "GH-413", "--json"]);
      const runB = await laneB.scenario.invoke(["dispatch", "GH-414", "--json"]);
      expect(runA.exit).toBe(0);
      expect(runB.exit).toBe(0);

      // Exactly one stop, carrying lane A's own handle.
      expect(stopCalls).toHaveLength(1);
      expect(stopCalls[0]?.handle?.sessionId).toBe("session-1");

      // The signalled set is A's session pid plus its non-server group member.
      const signalled = new Set(signals.map((record) => record.pid));
      expect(signalled).toEqual(new Set([900, 901]));
      // No group signal: the group carries the server.
      expect(signals.some((record) => record.kind === "group")).toBe(false);

      // No signal reaches lane B's session or the shared server.
      expect(signalled.has(910)).toBe(false);
      expect(signalled.has(911)).toBe(false);
      expect(signalled.has(950)).toBe(false);
      expect(rows.find((row) => row.pid === 950)?.live).toBe(true);

      // A's park is recorded; B's delivered result is unchanged.
      expect(
        laneA.peak.parks.some(
          (park) => park.cause === "peak-window" && park.recoveryState === "parked",
        ),
      ).toBe(true);
      expect(laneB.peak.stopCalls).toHaveLength(0);
      expect(laneB.peak.parks).toHaveLength(0);
      expect(laneB.peak.resumed()).toBe(0);
    } finally {
      laneA.scenario.dispose();
      laneB.scenario.dispose();
    }
  }, 30_000);

  test("a clean group still receives the delivered group signal", async () => {
    const rows = seededRows({ serverInAGroup: false });
    const signals: SignalRecord[] = [];
    const tree = createTree(rows, signals);
    const port = terminator(tree, "per-invocation-private-server");
    const stopCalls: StopCall[] = [];
    const laneA = createLaneScenario({
      label: "gh495-isolation-clean-group",
      nomination: "delivery",
      stop: stopThrough(port, stopCalls),
    });
    try {
      const run = await laneA.scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(stopCalls).toHaveLength(1);
      // The group the target leads is signalled: the session and its child.
      expect(signals.every((record) => record.kind === "group")).toBe(true);
      expect(new Set(signals.map((record) => record.pid))).toEqual(new Set([900, 901]));
      expect(
        laneA.peak.parks.some(
          (park) => park.cause === "peak-window" && park.recoveryState === "parked",
        ),
      ).toBe(true);
    } finally {
      laneA.scenario.dispose();
    }
  }, 30_000);

  test("a server-shaped process is never an exact-identity target", async () => {
    // A shared server that happens to carry this lane's title is excluded, so
    // a stop whose only remaining identity is server-shaped widens to nothing.
    const rows: ProcessRow[] = [
      {
        pid: 950,
        argv: ["opencode", "--title", "ticket-GH-239", "service", "start"],
        pgid: 950,
        live: true,
      },
    ];
    const signals: SignalRecord[] = [];
    const tree = createTree(rows, signals);
    const port = terminator(tree);
    const terminated = await port.terminate?.({
      handle: {
        harnessKind: "opencode",
        sessionId: "session-1",
        treeRoot: "/work/repo",
        workItemRef: "GH-239",
      },
      graceMs: 20_000,
    });
    expect(terminated?.ok).toBe(true);
    if (terminated?.ok === true) {
      expect(terminated.value.terminated).toBe(false);
    }
    expect(signals).toEqual([]);
    expect(rows[0]?.live).toBe(true);
  }, 30_000);

  test("the default managed mode signals only the exact client pid and leaves group peers and server alive", async () => {
    const rows = seededRows({ serverInAGroup: true });
    const signals: SignalRecord[] = [];
    const tree = createTree(rows, signals);
    const port = terminator(tree);
    const terminated = await port.terminate?.({
      handle: {
        harnessKind: "opencode",
        sessionId: "session-1",
        treeRoot: "/work/repo",
        workItemRef: "GH-239",
      },
      graceMs: 20_000,
    });
    expect(terminated?.ok).toBe(true);
    if (terminated?.ok === true) {
      expect(terminated.value.terminated).toBe(true);
    }
    expect(signals.every((record) => record.kind === "pid")).toBe(true);
    expect(signals.map((record) => record.pid)).toEqual([900]);
    expect(rows.find((row) => row.pid === 901)?.live).toBe(true);
    expect(rows.find((row) => row.pid === 950)?.live).toBe(true);
  }, 30_000);

  test("a declared shared-server mode signals only the exact client pid", async () => {
    // A clean group in `running-server-client` still signals only the client:
    // the mode rule never group-signals, so a sibling in the group survives.
    const rows = seededRows({ serverInAGroup: false });
    const signals: SignalRecord[] = [];
    const tree = createTree(rows, signals);
    const port = terminator(tree, "running-server-client");
    const terminated = await port.terminate?.({
      handle: {
        harnessKind: "opencode",
        sessionId: "session-1",
        treeRoot: "/work/repo",
        workItemRef: "GH-239",
      },
      graceMs: 20_000,
    });
    expect(terminated?.ok).toBe(true);
    expect(signals.every((record) => record.kind === "pid")).toBe(true);
    expect(signals.map((record) => record.pid)).toEqual([900]);
    expect(rows.find((row) => row.pid === 901)?.live).toBe(true);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 RFIND-14 — a server-only match is reaped evidence, never a park      */
/* ------------------------------------------------------------------------- */

describe("TC-PEAK-022c a server-only exact-identity match refuses instead of parking", () => {
  test("reaped reports the match, nothing is signalled, and the composed stop parks nothing", async () => {
    // The lane's session is already gone: the only process carrying its
    // session id or title is a server-shaped `api` process, which the target
    // rule never signals. That match is reaped evidence, not an absent session,
    // so the composed stop must stay unconfirmed and park nothing.
    const rows: ProcessRow[] = [
      {
        pid: 950,
        argv: ["opencode", "api", "--session", "session-1", "--title", "ticket-GH-239"],
        pgid: 950,
        live: true,
      },
    ];
    const signals: SignalRecord[] = [];
    const tree = createTree(rows, signals);
    const port = terminator(tree);
    const handle: HarnessSessionHandle = {
      harnessKind: "opencode",
      sessionId: "session-1",
      treeRoot: "/work/repo",
      workItemRef: "GH-239",
    };
    const terminated = await port.terminate?.({ handle, graceMs: 20_000 });
    expect(terminated?.ok).toBe(true);
    if (terminated?.ok === true) {
      expect(terminated.value).toEqual({ terminated: false, escalated: false, reaped: true });
    }
    // No server-shaped pid is ever signalled, and the server survives.
    expect(signals).toEqual([]);
    expect(rows[0]?.live).toBe(true);

    // The composed park-edge stop consumes those facts: reaped with nothing
    // signalled is the unconfirmed answer, so the window parks nothing.
    const stopCalls: StopCall[] = [];
    const lane = createLaneScenario({
      label: "gh495-server-only-match",
      nomination: "delivery",
      stop: stopThrough(port, stopCalls),
    });
    try {
      const run = await lane.scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      expect(stopCalls.length).toBeGreaterThanOrEqual(1);
      expect(lane.peak.parks.filter((park) => park.cause === "peak-window")).toHaveLength(0);
    } finally {
      lane.scenario.dispose();
    }
  }, 30_000);
});
