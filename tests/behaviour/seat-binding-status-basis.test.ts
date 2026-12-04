/**
 * GH-422 F-6, DM-8, DM-4, DEC-8, NFR-1 (TC-SEATB-VIEW-002).
 *
 * The disclosed basis: `recorded` when the lane record carries its binding set,
 * `resolved-at-read` when a pre-change lane carries only its nomination and the
 * set is resolved from the current configuration — marked non-authoritative,
 * never written back — and no seat member at all (never an empty list, never a
 * zero-count "all matched") for a lane with neither. The read writes nothing.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { renderDispatchStatusText } from "../../packages/cli/src/output/dispatch-text";
import { laneSeatSessionIds } from "../../packages/cli/src/production";
import { readOperatorStatus } from "../../packages/core/src/app/dispatch-lane-view";
import {
  appendDispatchLane,
  readDispatchLanes,
  readDispatchSeatBindings,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  compareSeatBinding,
  seatBindingVerificationView,
} from "../../packages/core/src/app/dispatch-seat-binding";
import {
  boundedLaneSeats,
  type DispatchLaneRecord,
  type DispatchSeatFacts,
  type DispatchSeatFactsPort,
  type DispatchStatusData,
  type SeatBindingProjectionSession,
  type SeatBindingSet,
} from "../../packages/core/src/contracts/index";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const NOW = "2026-12-01T00:00:00.000Z";

const MOVED_MODEL = "deepseek/deepseek-v4-pro";

const checkoutAgents = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

/** The current configuration's set, with one seat's model optionally moved. */
const currentSet = (input: { readonly movePm: boolean }): SeatBindingSet => {
  const profiles = readProfiles(ROOT);
  const delivery = profiles.profiles.delivery;
  if (delivery === undefined) throw new Error("the delivery profile is absent");
  const pm = delivery.seats.pm;
  if (pm === undefined) throw new Error("the pm seat is absent");
  const moved = {
    ...profiles,
    profiles: {
      ...profiles.profiles,
      delivery: {
        ...delivery,
        seats: { ...delivery.seats, pm: { ...pm, model: MOVED_MODEL } },
      },
    },
  };
  return resolveSeatBindingSet({
    profiles: input.movePm ? moved : profiles,
    profileName: "delivery",
    checkoutAgents: checkoutAgents(),
    namePrefix: NAME_PREFIX,
  });
};

const laneRecord = (input: {
  readonly ref: string;
  readonly providerProfile?: string;
  readonly seats?: boolean;
}): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref: input.ref,
  repository: "github.com/owner/repo",
  attemptId: `attempt-${input.ref}`,
  sessionId: `session-${input.ref}`,
  harnessKind: "opencode",
  owner: { processId: 4242, startedAt: NOW },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  ...(input.providerProfile === undefined ? {} : { providerProfile: input.providerProfile }),
  ...(input.seats === true
    ? { seats: boundedLaneSeats(currentSet({ movePm: false }).entries) }
    : {}),
  recordedAt: NOW,
});

/**
 * The composition's read-time resolver, reproduced over the test's own facts:
 * the record's own set (basis `recorded`) or the current configuration's
 * (`resolved-at-read`), compared over the injected projection.
 */
const seatFactsWith =
  (input: {
    readonly current: () => SeatBindingSet;
    readonly sessions: (sessionId: string) => readonly SeatBindingProjectionSession[];
    readonly reads: { count: number };
  }): DispatchSeatFactsPort =>
  (request): DispatchSeatFacts | undefined => {
    const record = request.record;
    if (record === undefined) return undefined;
    let set: SeatBindingSet;
    let basis: "recorded" | "resolved-at-read";
    if (record.seats !== undefined) {
      set = { profile: record.providerProfile ?? "", entries: record.seats.entries };
      basis = "recorded";
    } else if (record.providerProfile !== undefined) {
      set = input.current();
      basis = "resolved-at-read";
    } else {
      return undefined;
    }
    const seats = boundedLaneSeats(set.entries);
    input.reads.count += 1;
    const payload = compareSeatBinding({
      ref: record.ref,
      repository: record.repository,
      attemptId: record.attemptId,
      providerProfile: set.profile,
      verifiedAt: NOW,
      set,
      sessions: input.sessions(record.sessionId),
    });
    return { seats, seatVerification: seatBindingVerificationView(payload, basis) };
  };

const withStore = async <T>(
  label: string,
  records: readonly DispatchLaneRecord[],
  body: (input: {
    readonly store: ReturnType<typeof createDispatchState>["store"];
    readonly state: ReturnType<typeof createDispatchState>;
  }) => Promise<T>,
): Promise<T> => {
  const state = createDispatchState(label);
  try {
    for (const record of records) {
      const appended = appendDispatchLane(state.store, state.fenceToken, record);
      expect(appended.ok).toBe(true);
    }
    return await body({ store: state.store, state });
  } finally {
    state.dispose();
  }
};

const readStatus = async (input: {
  readonly store: ReturnType<typeof createDispatchState>["store"];
  readonly ref: string;
  readonly seatFacts: DispatchSeatFactsPort;
}): Promise<DispatchStatusData> => {
  const read = await readOperatorStatus({
    store: input.store,
    repository: "github.com/owner/repo",
    ref: input.ref,
    probe: () => "live",
    seatFacts: input.seatFacts,
  });
  if (!read.ok) throw new Error(`the status read failed (${read.code})`);
  return read.data;
};

const matchedSession = (
  sessionId: string,
  set: SeatBindingSet,
): readonly SeatBindingProjectionSession[] => [
  {
    sessionId,
    groups: set.entries.slice(0, 2).map((entry) => ({
      sessionId,
      agent: entry.agent,
      model: entry.model,
    })),
  },
];

describe("TC-SEATB-VIEW-002 the disclosed basis", () => {
  test("a pre-change lane answers the resolved-at-read set, disclosed", async () => {
    const current = () => currentSet({ movePm: false });
    const reads = { count: 0 };
    await withStore(
      "gh422-basis-resolved",
      [laneRecord({ ref: "GH-501", providerProfile: "delivery" })],
      async ({ store }) => {
        const data = await readStatus({
          store,
          ref: "GH-501",
          seatFacts: seatFactsWith({
            current,
            sessions: (id) => matchedSession(id, current()),
            reads,
          }),
        });
        expect(data.seats?.entries).toHaveLength(24);
        expect(data.seatVerification?.basis).toBe("resolved-at-read");
        expect(reads.count).toBe(1);
        const human = renderDispatchStatusText(data);
        // The disclosure is carried by both renderings, never as the record's.
        expect(human).toContain("seatVerificationBasis=resolved-at-read");
        expect(JSON.stringify(data)).toContain('"resolved-at-read"');
      },
    );
  });

  test("the read writes nothing: the record and the store are unchanged", async () => {
    const current = () => currentSet({ movePm: false });
    const reads = { count: 0 };
    await withStore(
      "gh422-basis-nowrite",
      [laneRecord({ ref: "GH-502", providerProfile: "delivery" })],
      async ({ store, state }) => {
        void state;
        const before = readDispatchLanes(store);
        expect(before.ok).toBe(true);
        if (!before.ok) return;
        await readStatus({
          store,
          ref: "GH-502",
          seatFacts: seatFactsWith({
            current,
            sessions: (id) => matchedSession(id, current()),
            reads,
          }),
        });
        const after = readDispatchLanes(store);
        expect(after.ok).toBe(true);
        if (!after.ok) return;
        expect(after.records).toEqual(before.records);
        const family = readDispatchSeatBindings(store);
        expect(family.ok && family.records).toHaveLength(0);
      },
    );
  });

  test("the recorded set wins over the current configuration; the resolved set follows it", async () => {
    const reads = { count: 0 };
    const recordedSet = currentSet({ movePm: false });
    await withStore(
      "gh422-basis-distinguishable",
      [
        laneRecord({ ref: "GH-503", providerProfile: "delivery", seats: true }),
        laneRecord({ ref: "GH-504", providerProfile: "delivery" }),
      ],
      async ({ store }) => {
        // The current configuration moves `pm`; the recorded lane must not.
        const moved = () => currentSet({ movePm: true });
        const recorded = await readStatus({
          store,
          ref: "GH-503",
          seatFacts: seatFactsWith({
            current: moved,
            sessions: (id) => matchedSession(id, recordedSet),
            reads,
          }),
        });
        expect(recorded.seatVerification?.basis).toBe("recorded");
        const committedPm = recordedSet.entries.find((entry) => entry.agent === "pm")?.model;
        const recordedPm = recorded.seats?.entries.find((entry) => entry.agent === "pm");
        expect(recordedPm?.model).toBe(committedPm ?? "");

        const resolved = await readStatus({
          store,
          ref: "GH-504",
          seatFacts: seatFactsWith({
            current: moved,
            sessions: (id) => matchedSession(id, moved()),
            reads,
          }),
        });
        expect(resolved.seatVerification?.basis).toBe("resolved-at-read");
        expect(resolved.seats?.entries.find((entry) => entry.agent === "pm")?.model).toBe(
          MOVED_MODEL,
        );
      },
    );
  });

  test("a lane with neither a set nor a nomination answers no seat member at all", async () => {
    const reads = { count: 0 };
    await withStore("gh422-basis-absent", [laneRecord({ ref: "GH-505" })], async ({ store }) => {
      const data = await readStatus({
        store,
        ref: "GH-505",
        seatFacts: seatFactsWith({
          current: () => currentSet({ movePm: false }),
          sessions: () => [],
          reads,
        }),
      });
      expect("seats" in data).toBe(false);
      expect("seatVerification" in data).toBe(false);
      expect(reads.count).toBe(0);
      const human = renderDispatchStatusText(data);
      expect(human).not.toContain("seat ");
      expect(human).not.toContain("seatVerification");
    });
  });
});

describe("TC-SEATB-VIEW-002 (review-iter-2 F-2) the status read requests every root", () => {
  test("two attempt records naming different roots: both are requested, then the lane's own", () => {
    const ids = laneSeatSessionIds({
      ref: "GH-506",
      sessionId: "ses-lane",
      attempts: [
        { ref: "GH-506", sessionIds: ["ses-root-a"] },
        { ref: "GH-506", sessionIds: ["ses-root-b", "ses-root-a"] },
      ],
    });
    // First-seen order, every recorded root, then the lane record's own id.
    expect(ids).toEqual(["ses-root-a", "ses-root-b", "ses-lane"]);
  });

  test("another ref's attempts contribute nothing, and no duplicates survive", () => {
    const ids = laneSeatSessionIds({
      ref: "GH-506",
      sessionId: "ses-root-a",
      attempts: [
        { ref: "GH-506", sessionIds: ["ses-other"] },
        { ref: "GH-000", sessionIds: ["ses-ignored"] },
        { ref: "GH-506" },
      ],
    });
    expect(ids).toEqual(["ses-other", "ses-root-a"]);
  });
});
