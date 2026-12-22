/**
 * GH-422 F-5, DM-7, DEC-6, DEC-8, DEC-16 (TC-SEATB-PIVOT-001..006, INV-004).
 *
 * One fact per differing identity: the four closed verdicts with the exact
 * normalisation, the ordered total fold rule, the record's three sort keys, the
 * append-on-change key, the disclosed per-session cap and entry bound, and the
 * identity-only projection reproducing the delivered grouping — the delivered
 * `multi-group` and `switched` stores included.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createBunSqliteStoreOpener } from "../../packages/adapters/src/harness/index";
import {
  createOpencodeSeatProjection,
  createOpencodeTelemetryExtractor,
} from "../../packages/adapters/src/harness/telemetry-opencode";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import {
  appendDispatchSeatBinding,
  isDispatchSeatBindingPayload,
  readDispatchAttempts,
  readDispatchLanes,
  readDispatchSeatBindings,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  compareSeatBinding,
  foldCounts,
  foldSeatBinding,
  seatBindingEntryKey,
  seatBindingVerificationView,
} from "../../packages/core/src/app/dispatch-seat-binding";
import {
  DISPATCH_SEAT_BINDING_RECORD_KIND,
  HARNESS_OBSERVED_ABSENCE_PLACEHOLDER,
  SEAT_BINDING_WALK_SESSION_BOUND,
  type DispatchSeatBindingPayload,
  type QueueParkRecord,
  type SeatBindingProjectionSession,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { createPeakFixture, readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE, createDispatchState } from "../fixtures/dispatch/harness";
import {
  createProcessTreeModel,
  createStallPort,
  type IterationScript,
  sourcedReadings,
} from "../fixtures/dispatch/parity/terminate";
import { artifacts, readOk } from "../fixtures/dispatch/truth";
import { buildOpencodeStore, ROOT_SESSION } from "../fixtures/harness/opencode-store/build";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";
import { withFreshSessionOnResume } from "../fixtures/seat-binding/restart-double";
import { buildStoreA, STORE_A_CHILD_C } from "../fixtures/seat-binding/store";
import { buildWideTreeStore, WIDE_TREE_ADVISOR_AGENT } from "../fixtures/seat-binding/wide-tree";

const ROOT = process.cwd();

const checkoutAgents = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const set = () =>
  resolveSeatBindingSet({
    profiles: readProfiles(ROOT),
    profileName: "delivery",
    checkoutAgents: checkoutAgents(),
    namePrefix: NAME_PREFIX,
  });

const compare = (sessions: readonly SeatBindingProjectionSession[]) =>
  compareSeatBinding({
    ref: "GH-422",
    repository: "github.com/owner/repo",
    attemptId: "attempt-1",
    providerProfile: "delivery",
    verifiedAt: "2026-12-01T00:00:00.000Z",
    set: set(),
    sessions,
  });

const group = (sessionId: string, agent: string | null, model: string | null) =>
  ({ sessionId, agent, model }) as const;

describe("TC-SEATB-PIVOT-003 the four closed verdicts", () => {
  test("matched, diverged, unobserved and unbound, with the exact normalisation", () => {
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [
          group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash"),
          group("ses-a", "coder", "deepseek/deepseek-v4-pro"),
          group("ses-a", "runner", null),
          group("ses-a", "general", "deepseek/deepseek-flash"),
        ],
      },
    ]);
    const verdicts = Object.fromEntries(payload.entries.map((entry) => [entry.agent, entry]));
    expect(verdicts.pm?.verdict).toBe("matched");
    expect(verdicts.coder?.verdict).toBe("diverged");
    expect(verdicts.runner?.verdict).toBe("unobserved");
    expect(verdicts.runner?.reason).toBe("no-model-identity");
    expect(verdicts.general?.verdict).toBe("unbound");
    expect(verdicts.general?.seat).toBeNull();
    expect(payload.counts).toEqual({ matched: 1, diverged: 1, unobserved: 1, unbound: 1 });
    expect(payload.basis).toBe("recorded");
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
  }, 30_000);

  test("the variant is compared only when the binding declares one", () => {
    expect(
      compare([
        {
          sessionId: "ses-a",
          groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash#reasoning")],
        },
      ]).entries[0]?.verdict,
    ).toBe("matched");
  }, 30_000);

  test("the corner: a group with no recorded agent records no entry", () => {
    const payload = compare([{ sessionId: "ses-a", groups: [group("ses-a", null, null)] }]);
    expect(payload.entryCount).toBe(0);
    expect(payload.counts).toEqual({ matched: 0, diverged: 0, unobserved: 0, unbound: 0 });
  }, 30_000);

  test("a binding entry with no seat and no model is unbound, never unobserved", () => {
    const payload = compareSeatBinding({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      attemptId: "attempt-1",
      providerProfile: "delivery",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      set: {
        profile: "delivery",
        entries: [
          { agent: "editor", seat: null, model: null, variable: "OC_JAISHIP_AGENT_EDITOR_MODEL" },
        ],
      },
      sessions: [
        { sessionId: "ses-a", groups: [group("ses-a", "editor", "zai-coding-plan/glm-5.4")] },
      ],
    });
    expect(payload.entries[0]?.verdict).toBe("unbound");
    expect(payload.entries[0]?.reason).toBeUndefined();
    expect(payload.counts).toEqual({ matched: 0, diverged: 0, unobserved: 0, unbound: 1 });
  }, 30_000);
});

describe("TC-SEATB-PIVOT-002 the ordered total fold", () => {
  test("one session, one agent, two models: two entries, one identity, one verdict", () => {
    const pm = set().entries.find((entry) => entry.agent === "pm");
    if (pm?.model === null || pm?.model === undefined) throw new Error("pm is unbound");
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [group("ses-a", "pm", pm.model), group("ses-a", "pm", "other/model")],
      },
    ]);
    expect(payload.entries).toHaveLength(2);
    const fold = foldSeatBinding(payload);
    expect(fold.size).toBe(1);
    expect([...fold.values()]).toEqual(["diverged"]);
    expect(foldCounts(fold)).toMatchObject({ diverged: 1 });
  }, 30_000);

  test("matched plus unobserved folds to unobserved, never matched", () => {
    const pm = set().entries.find((entry) => entry.agent === "pm");
    if (pm?.model === null || pm?.model === undefined) throw new Error("pm is unbound");
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [group("ses-a", "pm", pm.model), group("ses-a", "pm", null)],
      },
    ]);
    expect([...foldSeatBinding(payload).values()]).toEqual(["unobserved"]);
  }, 30_000);

  test("an unbound identity folds to unbound once", () => {
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [group("ses-a", "general", "a/b"), group("ses-a", "general", "c/d")],
      },
    ]);
    expect([...foldSeatBinding(payload).values()]).toEqual(["unbound"]);
  }, 30_000);

  test("the append-on-change key is order-independent", () => {
    const first = compare([
      { sessionId: "ses-a", groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash")] },
      { sessionId: "ses-b", groups: [group("ses-b", "coder", "deepseek/deepseek-flash")] },
    ]);
    const reversed = { ...first, entries: [...first.entries].reverse() };
    expect(seatBindingEntryKey(reversed)).toBe(seatBindingEntryKey(first));
  }, 30_000);

  test("the key moves with the whole-pass totals, not only the kept entries", () => {
    const first = compare([
      { sessionId: "ses-a", groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash")] },
    ]);
    // Same kept entries, different totals beyond the cut: the second pass must
    // append rather than compare equal (review F-8).
    expect(seatBindingEntryKey({ ...first, entryCount: 2 })).not.toBe(seatBindingEntryKey(first));
    expect(
      seatBindingEntryKey({
        ...first,
        counts: { matched: 1, diverged: 0, unobserved: 0, unbound: 1 },
      }),
    ).not.toBe(seatBindingEntryKey(first));
  }, 30_000);
});

/** One observed identity the projection and the delivered capture both state. */
type ObservedIdentity = {
  readonly sessionId: string;
  readonly agent: string | null;
  readonly model: string | null;
};

type StoreUnderTest = {
  readonly path: string;
  readonly heldSessionIds: readonly string[];
};

const projectionOf = (storePath: string) =>
  createOpencodeSeatProjection({
    opener: createBunSqliteStoreOpener(),
    storePath,
    now: () => "2026-12-01T00:00:00.000Z",
  });

const identityOrder = (identity: ObservedIdentity): string =>
  `${identity.sessionId}\u0000${identity.agent ?? ""}\u0000${identity.model ?? ""}`;

/** The projection's groups as a sorted identity list (order is not the fact under test). */
const projectedIdentities = (
  sessions: readonly SeatBindingProjectionSession[],
): ObservedIdentity[] =>
  sessions
    .flatMap((session) => session.groups)
    .map((entry) => ({ sessionId: entry.sessionId, agent: entry.agent, model: entry.model }))
    .sort((left, right) => (identityOrder(left) < identityOrder(right) ? -1 : 1));

/**
 * The DELIVERED extractor's grouping as the oracle (test plan TC-SEATB-PIVOT-001):
 * the projection must reproduce exactly the `(session, agent, model)` groups the
 * delivered capture attributes, never a count that the root alone satisfies.
 */
const deliveredIdentities = (store: StoreUnderTest): ObservedIdentity[] => {
  const captured = createOpencodeTelemetryExtractor({
    opener: createBunSqliteStoreOpener(),
    storePath: store.path,
    now: () => "2026-12-01T00:00:00.000Z",
  }).extract({
    workItemRef: "GH-422",
    runId: "run-1",
    heldSessionIds: store.heldSessionIds,
  });
  if (!captured.ok) throw new Error(`the delivered capture failed: ${captured.error.summary}`);
  return captured.value.records
    .map((record) => ({
      sessionId: record.sessionId,
      agent: record.agent === HARNESS_OBSERVED_ABSENCE_PLACEHOLDER ? null : record.agent,
      model: record.model === HARNESS_OBSERVED_ABSENCE_PLACEHOLDER ? null : record.model,
    }))
    .sort((left, right) => (identityOrder(left) < identityOrder(right) ? -1 : 1));
};

describe("TC-SEATB-PIVOT-006 the bounds and the projection", () => {
  test("the entry bound truncates with a counted remainder; sessionCap accumulates", () => {
    const groups = Array.from({ length: 70 }, (_, index) =>
      group("ses-a", "runner", `provider/model-${String(index)}`),
    );
    const payload = compare([
      { sessionId: "ses-a", groups, sessionCap: { cap: 16, kept: 16, omitted: 2 } },
      {
        sessionId: "ses-b",
        groups: [group("ses-b", "pm", "zai-coding-plan/glm-5.3-flash")],
        sessionCap: { cap: 16, kept: 16, omitted: 1 },
      },
    ]);
    expect(payload.entryCount).toBe(71);
    expect(payload.entries).toHaveLength(64);
    expect(payload.truncation).toEqual({ omitted: 7, cap: 64 });
    expect(payload.sessionCap).toEqual({ cap: 16, kept: 32, omitted: 3 });
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
  }, 30_000);

  test("the projection reads the delivered multi-group store's usage-row-only group", () => {
    const store = buildOpencodeStore({ variant: "multi-group" });
    const projection = createOpencodeSeatProjection({
      opener: createBunSqliteStoreOpener(),
      storePath: store.path,
      now: () => "2026-12-01T00:00:00.000Z",
    });
    const sessions = projection({ sessionIds: store.heldSessionIds }).sessions;
    expect(sessions).toHaveLength(2);
    expect(sessions.flatMap((session) => session.groups)).toHaveLength(3);
    // Equality, not a lower bound: the delivered extractor is the oracle.
    expect(projectedIdentities(sessions)).toEqual(deliveredIdentities(store));
  }, 30_000);

  test("the projection reads the delivered switched store without a phantom pair", () => {
    const store = buildOpencodeStore({ variant: "switched" });
    const sessions = projectionOf(store.path)({ sessionIds: store.heldSessionIds }).sessions;
    expect(sessions).toHaveLength(2);
    const groups = sessions.flatMap((session) => session.groups);
    expect(groups).toHaveLength(3);
    // Every projected pair is backed by at least one usage row: a switch row
    // alone forms no group. The delivered grouping is the oracle.
    expect(projectedIdentities(sessions)).toEqual(deliveredIdentities(store));
    expect(
      groups.some((entry) => entry.agent === "agent-c" && entry.model === "zai/glm-5#judgment"),
    ).toBe(false);
  }, 30_000);

  test("the projection reproduces store A's five groups over three sessions", () => {
    const store = buildStoreA();
    const sessions = projectionOf(store.path)({ sessionIds: store.heldSessionIds }).sessions;
    expect(sessions).toHaveLength(3);
    expect(sessions.flatMap((session) => session.groups)).toHaveLength(5);
    expect(projectedIdentities(sessions)).toEqual(deliveredIdentities(store));
    // The message-less session's group comes from the session row alone.
    const messageLess = sessions.find((session) => session.sessionId === STORE_A_CHILD_C);
    expect(messageLess?.groups[0]).toEqual({
      sessionId: STORE_A_CHILD_C,
      agent: "spec-writer",
      model: null,
    });
  }, 30_000);

  test("the tree walk reaches a child session the held root alone does not name", () => {
    const store = buildOpencodeStore({ variant: "multi-group" });
    const onlyRoot = projectionOf(store.path)({ sessionIds: [ROOT_SESSION] }).sessions;
    expect(onlyRoot.map((session) => session.sessionId).sort()).toEqual([
      "ses_child_a",
      "ses_root",
    ]);
  }, 30_000);

  test("the rootGroups: 17 fixture caps at 16 groups and discloses the omission", () => {
    const store = buildOpencodeStore({ rootGroups: 17 });
    const sessions = projectionOf(store.path)({ sessionIds: store.heldSessionIds }).sessions;
    expect(sessions).toHaveLength(2);
    const root = sessions.find((session) => session.sessionId === ROOT_SESSION);
    expect(root?.groups).toHaveLength(16);
    expect(root?.sessionCap).toEqual({ cap: 16, kept: 16, omitted: 2 });
    const payload = compare(sessions);
    expect(payload.entryCount).toBe(17);
    expect(payload.entries).toHaveLength(17);
    expect(payload.truncation).toBeUndefined();
    expect(payload.sessionCap).toEqual({ cap: 16, kept: 16, omitted: 2 });
  }, 30_000);

  test("the payload shrinks to the 16 KiB byte bound with a counted entry truncation", () => {
    const long = "m".repeat(180);
    const bindingModel = `${long}-binding`;
    const groups = Array.from({ length: 64 }, (_, index) => ({
      sessionId: `${long}-${String(index)}`,
      agent: "editor",
      model: `${long}-${String(index)}`,
    }));
    const payload = compareSeatBinding({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      attemptId: "attempt-1",
      providerProfile: "delivery",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      set: {
        profile: "delivery",
        entries: [{ agent: "editor", seat: "editor", model: bindingModel, variable: "V" }],
      },
      sessions: [{ sessionId: `ses-${long}`, groups }],
    });
    // It shrank rather than throwing, and the omission is counted.
    expect(payload.entryCount).toBe(64);
    expect(payload.entries.length).toBeLessThan(64);
    expect(payload.truncation).toEqual({ omitted: 64 - payload.entries.length, cap: 64 });
    expect(Buffer.byteLength(JSON.stringify(payload), "utf8")).toBeLessThanOrEqual(16 * 1024);
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
  }, 30_000);

  test("the ledger appends on change and never rewrites", () => {
    const state = createDispatchState("gh422-seat-binding-ledger");
    const payload = compare([
      { sessionId: "ses-a", groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash")] },
    ]);
    const first = appendDispatchSeatBinding(state.store, state.fenceToken, payload);
    expect(first.ok).toBe(true);
    const read = readDispatchSeatBindings(state.store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.records).toHaveLength(1);
    expect(read.records[0]).toEqual(payload);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* The walk bound and its disclosure (review-iter-2 F-1)                      */
/* ------------------------------------------------------------------------- */

describe("TC-SEATB-PIVOT-001 the walk bound covers a lane and discloses a cut", () => {
  const readTree = (storePath: string, sessionIds: readonly string[], maxSessions?: number) =>
    createOpencodeSeatProjection({
      opener: createBunSqliteStoreOpener(),
      storePath,
      now: () => "2026-12-01T00:00:00.000Z",
      ...(maxSessions === undefined ? {} : { maxSessions }),
    })({ sessionIds });

  const payloadOf = (read: ReturnType<typeof readTree>): ReturnType<typeof compareSeatBinding> =>
    compareSeatBinding({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      attemptId: "attempt-1",
      providerProfile: "delivery",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      set: set(),
      sessions: read.sessions,
      ...(read.walkTruncation === undefined ? {} : { walkTruncation: read.walkTruncation }),
    });

  test("the declared bound is larger than a lane's tree and the capture's own cap", () => {
    expect(SEAT_BINDING_WALK_SESSION_BOUND).toBeGreaterThan(118);
    // The capture's spend-read bound is untouched and independent.
    expect(SEAT_BINDING_WALK_SESSION_BOUND).toBeGreaterThan(64);
  }, 30_000);

  test("a 106-node lane is classified whole, last-sorting divergent seat included", () => {
    const store = buildWideTreeStore({ runnerChildren: 100, advisorChildren: 5 });
    const read = readTree(store.path, [store.rootId]);
    // The whole tree: root plus every child, well inside the declared bound.
    expect(read.sessions).toHaveLength(106);
    expect(read.walkTruncation).toBeUndefined();
    const payload = payloadOf(read);
    // The `decision-advisor` children sort last; a bound that cut the tail would
    // drop the whole divergent seat (the defect review-iter-2 F-1 proved).
    const advisor = payload.entries.filter((entry) => entry.agent === WIDE_TREE_ADVISOR_AGENT);
    expect(advisor).toHaveLength(5);
    expect(advisor.every((entry) => entry.verdict === "diverged")).toBe(true);
    expect(payload.walkTruncation).toBeUndefined();
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
  }, 30_000);

  test("a tree wider than the bound stops and discloses the counted cut", () => {
    const store = buildWideTreeStore({ runnerChildren: 10, advisorChildren: 1 });
    const read = readTree(store.path, [store.rootId], 4);
    // Twelve nodes, four classified: the cut is counted, not silent.
    expect(read.sessions).toHaveLength(4);
    expect(read.walkTruncation).toEqual({ bound: 4, read: 4, omitted: 8 });
    const payload = payloadOf(read);
    expect(payload.walkTruncation).toEqual({ bound: 4, read: 4, omitted: 8 });
    // The closed payload accepts the member and never an array.
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
    expect(
      isDispatchSeatBindingPayload({
        ...payload,
        walkTruncation: { bound: 4, read: [4], omitted: 8 },
      }),
    ).toBe(false);
  }, 30_000);

  test("a tree that fits exactly states no truncation", () => {
    const store = buildWideTreeStore({ runnerChildren: 2, advisorChildren: 1 });
    const read = readTree(store.path, [store.rootId], 4);
    expect(read.sessions).toHaveLength(4);
    expect(read.walkTruncation).toBeUndefined();
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* TC-SEATB-PIVOT-005 — the per-moment bound and the derived lane total       */
/* ------------------------------------------------------------------------- */

const LANE_REF = "GH-422";
const LANE_START = "2026-12-01T06:30:00.000Z";

/** The iteration scripts the stall double consumes, one per acquisition. */
const STALL: IterationScript = {
  liveness: [
    sourcedReadings({ traffic: 1, worktree: 1, process: 1 }),
    sourcedReadings({ traffic: 1, worktree: 1, process: 1 }),
  ],
  evidence: COMPLETED_EVIDENCE,
};
const CLEAN: IterationScript = {
  liveness: [
    sourcedReadings({ traffic: 1, worktree: 1, process: 1 }),
    sourcedReadings({ traffic: 5, worktree: 5, process: 5 }),
  ],
  evidence: COMPLETED_EVIDENCE,
};

/** One expired-but-still-parked standing park awaiting its recovery. */
const standingPark = (input: {
  readonly until: string;
  readonly recordedAt: string;
}): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: LANE_REF,
  cause: "peak-window",
  conditionType: "provider-window",
  condition: { type: "provider-window", expiresAt: input.until },
  recheckMs: 60_000,
  evaluatedAt: input.recordedAt,
  recoveryState: "parked",
  providerProfile: "delivery",
  until: input.until,
  graceDeadline: input.recordedAt,
  windowEnd: input.until,
  stoppedAt: input.recordedAt,
  preservation: "preserved",
  episodeId: "episode-1",
  recordedAt: input.recordedAt,
});

type LaneObservation = {
  readonly result: Awaited<ReturnType<typeof runDispatch>>;
  /** One pass per qualifying moment: the projection is invoked once each. */
  readonly passes: number;
  readonly acquisitions: number;
  /** The acquisitions already completed when each pass ran. */
  readonly acquisitionsAtPass: readonly number[];
  /** The `collect` calls already issued when each pass ran. */
  readonly collectsAtPass: readonly number[];
  readonly restarts: number;
  readonly resumes: number;
  readonly records: readonly DispatchSeatBindingPayload[];
  readonly attempts: number;
  readonly laneRecords: number;
  /** Each recorded attempt's evidence references. */
  readonly evidenceRefs: readonly (readonly string[])[];
  /** The session ids each pass requested, in call order. */
  readonly requested: readonly (readonly string[])[];
  /** Each recorded attempt's session ids. */
  readonly attemptSessionIds: readonly (readonly string[])[];
};

type LaneOptions = {
  readonly label: string;
  readonly restartBudget: number;
  readonly iterations: readonly IterationScript[];
  readonly projection: (input: {
    readonly sessionIds: readonly string[];
  }) => readonly SeatBindingProjectionSession[];
  /** A composed peak watch; absent keeps the one-shot delivered path. */
  readonly peak?: boolean;
  /** A park visible as the run's own open episode, seeded before the run. */
  readonly seededPark?: boolean;
  /** A park that appears when a restart is recorded (the two-moment arm). */
  readonly parkOnRestart?: boolean;
  /** Decorate the state store (e.g. refuse one record kind). */
  readonly wrapStore?: (store: StateStorePort) => StateStorePort;
  /** Answer each restart with a FRESH session identity (the F-2 arm). */
  readonly freshResumeSession?: boolean;
};

/**
 * One lane over the injected dispatch ports: the injected restart budget, an
 * injected standing-park resume count, the counting projection, and the
 * counting restart seam. No harness store, no network, no wall clock.
 */
const runLane = async (options: LaneOptions): Promise<LaneObservation> => {
  const state = createDispatchState(options.label);
  const peak =
    options.peak === true
      ? createPeakFixture({ startMs: Date.parse(LANE_START), rules: {}, watchEnabled: false })
      : undefined;
  let clockMs = Date.parse(LANE_START);
  const advance = (ms: number): void => {
    if (peak === undefined) clockMs += ms;
    else peak.clock.advance(ms);
  };
  const nowIso = (): string =>
    peak === undefined ? new Date(clockMs).toISOString() : peak.clock.iso();
  const model = createProcessTreeModel({ nowMs: () => Date.parse(nowIso()) });
  const stall = createStallPort({
    model,
    iterations: options.iterations,
    delay: async (ms) => {
      advance(ms);
    },
    terminateCapable: true,
  });
  const harnessPort =
    options.freshResumeSession === true
      ? withFreshSessionOnResume({ port: stall.port, model })
      : stall.port;
  if (peak !== undefined && options.seededPark === true) {
    peak.parks.push(standingPark({ until: LANE_START, recordedAt: LANE_START }));
  }
  const acquisitionsAtPass: number[] = [];
  const collectsAtPass: number[] = [];
  const requested: (readonly string[])[] = [];
  let restarts = 0;
  let passes = 0;
  const store = options.wrapStore?.(state.store) ?? state.store;
  try {
    const result = await runDispatch({
      store,
      fenceToken: state.fenceToken,
      harness: harnessPort,
      harnessKind: "opencode",
      descriptor: { kind: "host", workDirectory: state.root, environment: [] },
      prompt: "synthetic",
      ref: LANE_REF,
      evidenceClass: "pilot",
      repository: "github.com/owner/repo",
      handoverState: "dual-run",
      nowIso,
      newAttemptId: () => "attempt-1",
      newDivergenceId: () => "DIV-1",
      // A decisive artifact OUTSIDE the terminal pre-restart set: a stall keeps
      // its restart arm instead of short-circuiting on a terminal token.
      readTruth: async () =>
        readsFrom({ artifacts: readOk(artifacts({ branchCommits: 2, pmNotes: "complete" })) }),
      nominate: () => ({ ok: true, profile: "delivery" }),
      claimLease: () => ({ ok: true, leaseId: "lease-1" }),
      releaseLease: () => true,
      phaseLedger: { completed: 0, total: 9, variant: "full" },
      restartBudget: options.restartBudget,
      livenessIntervalMs: 30_000,
      waitForCadence:
        peak === undefined
          ? () => ({ promise: Promise.resolve(), cancel: () => {} })
          : peak.waitForCadence,
      delay: async (ms) => {
        advance(ms);
      },
      killGraceMs: 20_000,
      appendRestart: ({ recordedAt }) => {
        restarts += 1;
        if (peak !== undefined && options.parkOnRestart === true) {
          peak.parks.push(
            standingPark({
              until: new Date(Date.parse(recordedAt) - 60_000).toISOString(),
              recordedAt,
            }),
          );
        }
        return true;
      },
      ensureRestartExhaustion: () => true,
      seatBindingProjection: (request) => {
        passes += 1;
        acquisitionsAtPass.push(stall.acquisitions());
        collectsAtPass.push(stall.calls.filter((call) => call === "collect").length);
        requested.push([...request.sessionIds]);
        return { sessions: options.projection(request) };
      },
      seatBindingSet: () => set(),
      ...(peak === undefined ? {} : { peak: peak.peak }),
    });
    const records = readDispatchSeatBindings(state.store);
    const attempts = readDispatchAttempts(state.store);
    const lanes = readDispatchLanes(state.store);
    return {
      result,
      passes,
      acquisitions: stall.acquisitions(),
      acquisitionsAtPass,
      collectsAtPass,
      restarts,
      resumes: peak === undefined ? 0 : peak.resumed(),
      records: records.ok ? records.records : [],
      attempts: attempts.ok ? attempts.records.length : -1,
      laneRecords: lanes.ok ? lanes.records.length : -1,
      evidenceRefs: attempts.ok ? attempts.records.map((entry) => entry.evidenceRefs) : [],
      requested,
      attemptSessionIds: attempts.ok ? attempts.records.map((entry) => entry.sessionIds ?? []) : [],
    };
  } finally {
    state.dispose();
  }
};

/** One group per session, all matched, for a lane's projected facts. */
const matchedSessions = (
  observed: string,
  count: number,
): readonly SeatBindingProjectionSession[] => {
  const pm = set().entries.find((entry) => entry.agent === "pm");
  if (pm?.model === null || pm?.model === undefined) throw new Error("pm is unbound");
  return Array.from({ length: count }, (_, index) => ({
    sessionId: index === 0 ? observed : `${observed}-${String(index)}`,
    groups: [
      {
        sessionId: index === 0 ? observed : `${observed}-${String(index)}`,
        agent: "pm",
        model: pm.model,
      },
    ],
  }));
};

/** The derived lane total: the restarts it took, the resumes, the terminal pass. */
const derivedTotal = (restarts: number, resumes: number): number => restarts + resumes + 1;
/** The derived upper bound: the INJECTED budget, the INJECTED resumes, the one. */
const derivedBound = (budget: number, resumes: number): number => budget + resumes + 1;

describe("TC-SEATB-PIVOT-005 the per-moment bound and the derived lane total", () => {
  test("(i) a first acquisition only: no pass at the acquisition, no record", async () => {
    const lane = await runLane({
      label: "gh422-pivot-005-i",
      restartBudget: 3,
      iterations: [CLEAN],
      projection: () => [],
    });
    expect(lane.acquisitions).toBe(1);
    // The one pass is the terminal classification: restarts 0 + resumes 0 + 1.
    expect(lane.passes).toBe(derivedTotal(lane.restarts, lane.resumes));
    expect(lane.passes).toBe(1);
    // No pass ever runs before a session was acquired or before it collected.
    expect(lane.collectsAtPass.every((count) => count >= 1)).toBe(true);
    expect(lane.records).toHaveLength(0);
    expect(lane.attempts).toBe(1);
    expect(lane.laneRecords).toBe(0);
  }, 30_000);

  test("(ii) one restart out of a budget of 3: one pass per moment, append-on-change", async () => {
    const lane = await runLane({
      label: "gh422-pivot-005-ii",
      restartBudget: 3,
      iterations: [STALL, CLEAN],
      // A constant entry set: the later moments re-read it and append nothing
      // beyond the first record.
      projection: ({ sessionIds }) => matchedSessions(sessionIds[0] ?? "", 1),
    });
    expect(lane.restarts).toBe(1);
    expect(lane.acquisitions).toBe(2);
    // Exactly one pass at the second acquisition and one at the terminal
    // classification; each pass made exactly one bounded read.
    expect(lane.passes).toBe(derivedTotal(lane.restarts, lane.resumes));
    expect(lane.passes).toBe(2);
    expect(lane.acquisitionsAtPass).toEqual([2, 2]);
    expect(lane.collectsAtPass.every((count) => count >= 1)).toBe(true);
    // Append-on-change: the second pass reads the store and appends nothing.
    expect(lane.records).toHaveLength(1);
    // The lane took one restart of the injected budget, so it runs strictly
    // fewer passes than the derived bound and NEVER more.
    expect(lane.passes).toBeLessThan(derivedBound(3, 0));
  }, 30_000);

  test("(iii) the budget of 3 exhausted: the realised total is the derived bound", async () => {
    let call = 0;
    const lane = await runLane({
      label: "gh422-pivot-005-iii",
      restartBudget: 3,
      iterations: [STALL],
      projection: ({ sessionIds }) => {
        call += 1;
        return matchedSessions(sessionIds[0] ?? "", call);
      },
    });
    const budget = 3;
    expect(lane.restarts).toBe(budget);
    // One pass per later acquisition plus the terminal pass.
    expect(lane.passes).toBe(derivedTotal(lane.restarts, lane.resumes));
    expect(lane.passes).toBe(derivedBound(budget, lane.resumes));
    // Every later pass found a new entry set: one record per pass at most.
    expect(lane.records).toHaveLength(lane.passes);
    // The newest record is the lane's one fact per identity: the append folds
    // the earlier record, so no identity appears twice inside one record.
    const newest = lane.records[lane.records.length - 1];
    if (newest === undefined) throw new Error("no record was appended");
    const identities = newest.entries.map(
      (entry) => `${newest.attemptId}\u0000${entry.sessionId}\u0000${entry.agent}`,
    );
    expect(new Set(identities).size).toBe(identities.length);
    expect(lane.result.ok).toBe(true);
  }, 30_000);

  test("(iv) the bound moves with the injected budget, never with a constant", async () => {
    let call = 0;
    const lane = await runLane({
      label: "gh422-pivot-005-iv",
      restartBudget: 5,
      iterations: [STALL],
      projection: ({ sessionIds }) => {
        call += 1;
        return matchedSessions(sessionIds[0] ?? "", call);
      },
    });
    const budget = 5;
    expect(lane.restarts).toBe(budget);
    expect(lane.passes).toBe(derivedBound(budget, lane.resumes));
    expect(lane.passes).toBe(6);
    // A lane-level constant of 4 (the shipped budget's total) would stop here.
    expect(lane.passes).toBeGreaterThan(4);
  }, 30_000);

  test("(v) a standing-park resume is a moment that consumes no restart budget", async () => {
    const lane = await runLane({
      label: "gh422-pivot-005-v",
      restartBudget: 3,
      iterations: [CLEAN],
      peak: true,
      seededPark: true,
      projection: ({ sessionIds }) => matchedSessions(sessionIds[0] ?? "", 1),
    });
    // The resume is the only extra moment: no restart ordinal was consumed.
    expect(lane.restarts).toBe(0);
    expect(lane.resumes).toBe(1);
    expect(lane.acquisitions).toBe(2);
    expect(lane.passes).toBe(derivedTotal(lane.restarts, lane.resumes));
    expect(lane.passes).toBe(2);
    expect(lane.passes).toBeLessThanOrEqual(derivedBound(3, 1));
    expect(lane.records).toHaveLength(1);
  }, 30_000);

  test("(vi) one invocation holding a restart and a resume: two moments, one pass each", async () => {
    let call = 0;
    const lane = await runLane({
      label: "gh422-pivot-005-vi",
      restartBudget: 3,
      iterations: [STALL, CLEAN],
      peak: true,
      parkOnRestart: true,
      projection: ({ sessionIds }) => {
        call += 1;
        return matchedSessions(sessionIds[0] ?? "", call);
      },
    });
    expect(lane.restarts).toBe(1);
    expect(lane.resumes).toBe(1);
    // BOTH moments belong to ONE invocation, and neither was merged or skipped.
    expect(lane.acquisitions).toBe(3);
    expect(lane.passes).toBe(derivedTotal(lane.restarts, lane.resumes));
    expect(lane.passes).toBe(3);
    expect(lane.passes - 1).toBeGreaterThan(1);
    expect(lane.collectsAtPass.every((count) => count >= 1)).toBe(true);
    expect(lane.passes).toBeLessThanOrEqual(derivedBound(3, 1));
  }, 30_000);
  test("a refused verification append is disclosed, never silent", async () => {
    const lane = await runLane({
      label: "gh422-pivot-append-failed",
      restartBudget: 3,
      iterations: [STALL, CLEAN],
      projection: ({ sessionIds }) => matchedSessions(sessionIds[0] ?? "", 1),
      wrapStore: (store) => ({
        ...store,
        append: (handle, request) => {
          if (request.kind === DISPATCH_SEAT_BINDING_RECORD_KIND) {
            throw new Error("the store refused the verification record");
          }
          return store.append(handle, request);
        },
      }),
    });
    expect(lane.result.ok).toBe(true);
    expect(lane.records).toHaveLength(0);
    expect(lane.evidenceRefs.some((refs) => refs.includes("seat-binding:append-failed"))).toBe(
      true,
    );
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* The every-held-session-id rule (review-iter-2 F-2)                         */
/* ------------------------------------------------------------------------- */

describe("TC-SEATB-PIVOT-005 every held session identity reaches every pass", () => {
  test("a restart that issues a fresh session id: every pass requests both roots", async () => {
    const lane = await runLane({
      label: "gh422-pivot-held-ids",
      restartBudget: 3,
      iterations: [STALL, CLEAN],
      freshResumeSession: true,
      // One group per requested root, so a pass that dropped the earlier root
      // would also drop its entry.
      projection: ({ sessionIds }) => sessionIds.flatMap((id) => matchedSessions(id, 1)),
    });
    expect(lane.acquisitions).toBe(2);
    expect(lane.restarts).toBe(1);
    // The default spawn's id and the restart's FRESH id are both held, in
    // acquisition order; the double resumes into a distinct session identity.
    expect(lane.requested[0]).toEqual(["ses-loop-1", "ses-restart-1"]);
    // Every later pass, the terminal one included, requests every held id.
    expect(lane.requested).toEqual([
      ["ses-loop-1", "ses-restart-1"],
      ["ses-loop-1", "ses-restart-1"],
    ]);
    // The attempt record carries both ids, and the newest verification record
    // compares a group from each root.
    expect(lane.attemptSessionIds).toEqual([["ses-loop-1", "ses-restart-1"]]);
    const newest = lane.records[lane.records.length - 1];
    if (newest === undefined) throw new Error("no verification record was appended");
    expect([...new Set(newest.entries.map((entry) => entry.sessionId))].sort()).toEqual([
      "ses-loop-1",
      "ses-restart-1",
    ]);
  }, 30_000);

  test("the single-root control: a resume of the same session requests one id", async () => {
    const lane = await runLane({
      label: "gh422-pivot-held-ids-control",
      restartBudget: 3,
      iterations: [STALL, CLEAN],
      projection: ({ sessionIds }) => sessionIds.flatMap((id) => matchedSessions(id, 1)),
    });
    expect(lane.acquisitions).toBe(2);
    // The delivered stall double resumes the same session, so no second id
    // exists; the arm above is what makes the difference observable.
    expect(lane.requested).toEqual([["ses-loop-1"], ["ses-loop-1"]]);
    expect(lane.attemptSessionIds).toEqual([["ses-loop-1"]]);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* TC-SEATB-PIVOT-007 — the recorded pass and the live projection agree       */
/* ------------------------------------------------------------------------- */

/** The identity-keyed verdict map both paths must produce for the same facts. */
const verdictMap = (
  entries: readonly {
    readonly sessionId: string;
    readonly agent: string;
    readonly seat: string | null;
    readonly bindingModel: string | null;
    readonly recordedModel: string | null;
    readonly verdict: string;
  }[],
): Record<string, unknown> =>
  Object.fromEntries(
    entries.map((entry) => [
      `${entry.sessionId}\u0000${entry.agent}`,
      {
        verdict: entry.verdict,
        seat: entry.seat,
        bindingModel: entry.bindingModel,
        recordedModel: entry.recordedModel,
      },
    ]),
  );

describe("TC-SEATB-PIVOT-007 the recorded pass and the live projection", () => {
  const facts = (coderModel: string): readonly SeatBindingProjectionSession[] => [
    {
      sessionId: "ses-p7",
      groups: [
        {
          sessionId: "ses-p7",
          agent: "pm",
          model: set().entries.find((e) => e.agent === "pm")?.model ?? null,
        },
        { sessionId: "ses-p7", agent: "coder", model: coderModel },
        { sessionId: "ses-p7", agent: "runner", model: null },
        { sessionId: "ses-p7", agent: "general", model: "deepseek/deepseek-flash" },
      ],
    },
  ];

  test("identical facts: the same identity verdicts and counts, and the live read appends nothing", () => {
    const state = createDispatchState("gh422-pivot-007");
    try {
      const recordedPayload = compare(facts("deepseek/deepseek-v4-pro"));
      const appended = appendDispatchSeatBinding(state.store, state.fenceToken, recordedPayload);
      expect(appended.ok).toBe(true);
      const before = readDispatchSeatBindings(state.store);
      expect(before.ok && before.records).toHaveLength(1);

      // The live path: the same comparison, projected for a read surface.
      const live = seatBindingVerificationView(
        compare(facts("deepseek/deepseek-v4-pro")),
        "recorded",
      );
      expect(verdictMap(live.entries)).toEqual(verdictMap(recordedPayload.entries));
      expect(live.counts).toEqual(recordedPayload.counts);
      expect(live.basis).toBe("recorded");

      // Zero appends: the family still carries exactly the recorded pass.
      const after = readDispatchSeatBindings(state.store);
      expect(after.ok && after.records).toHaveLength(1);
    } finally {
      state.dispose();
    }
  }, 30_000);

  test("a mid-lane flip is visible at read time while the record stays put", () => {
    const state = createDispatchState("gh422-pivot-007-flip");
    try {
      const coder = set().entries.find((entry) => entry.agent === "coder");
      if (coder?.model === null || coder?.model === undefined) throw new Error("coder is unbound");
      const recordedPayload = compare(facts("deepseek/deepseek-v4-pro"));
      appendDispatchSeatBinding(state.store, state.fenceToken, recordedPayload);
      const recordedCoder = recordedPayload.entries.find((entry) => entry.agent === "coder");
      expect(recordedCoder?.verdict).toBe("diverged");

      // The store now reports the bound model: the live read flips, the record does not.
      const live = seatBindingVerificationView(compare(facts(coder.model)), "resolved-at-read");
      expect(live.entries.find((entry) => entry.agent === "coder")?.verdict).toBe("matched");
      expect(live.basis).toBe("resolved-at-read");
      const family = readDispatchSeatBindings(state.store);
      expect(family.ok && family.records).toHaveLength(1);
      expect(
        family.ok && family.records[0]?.entries.find((e) => e.agent === "coder")?.verdict,
      ).toBe("diverged");
    } finally {
      state.dispose();
    }
  }, 30_000);
});
