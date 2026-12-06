/**
 * GH-422 F-6, DM-8, DM-10, DEC-7, DEC-8, NFR-5, NFR-6 (TC-SEATB-VIEW-001).
 *
 * `dispatch status` on a lane whose record carries its binding set lists each
 * seat in roster order with its agent, seat, model and variable, and carries
 * the verification with its disclosed basis, instant, per-verdict counts and
 * at most 64 entries. The machine payload's new key set is exactly the declared
 * DM-8 set; the human lines are the committed golden byte-for-byte; the 32-entry
 * bound truncates with a counted remainder; and two key-insertion orders render
 * identical bytes.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderDispatchStatusText } from "../../packages/cli/src/output/dispatch-text";
import { compareSeatBinding } from "../../packages/core/src/app/dispatch-seat-binding";
import {
  boundedLaneSeats,
  type DispatchLaneRecord,
  type DispatchSeatVerification,
  SEATS_MAX_ENTRIES,
  type SeatBindingProjectionSession,
} from "../../packages/core/src/contracts/index";
import { buildStatusData } from "../../packages/core/src/domain/dispatch-operator-view";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { NAME_PREFIX, readProfiles, reverseKeyOrder } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const GOLDEN = join(ROOT, "tests/fixtures/seat-binding/golden");
const VERIFIED_AT = "2026-12-01T00:00:00.000Z";

const CHECKOUT_AGENTS = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const setOf = (profiles = readProfiles(ROOT)) =>
  resolveSeatBindingSet({
    profiles,
    profileName: "delivery",
    checkoutAgents: CHECKOUT_AGENTS(),
    namePrefix: NAME_PREFIX,
  });

const record = (): DispatchLaneRecord => ({
  schema: "delivery.dispatch.lane.v1",
  ref: "GH-422",
  repository: "github.com/owner/repo",
  attemptId: "attempt-422",
  sessionId: "session-422",
  harnessKind: "opencode",
  owner: { processId: 4242, startedAt: "2026-12-01T00:00:00.000Z" },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  providerProfile: "delivery",
  seats: boundedLaneSeats(setOf().entries),
  recordedAt: VERIFIED_AT,
});

const sessions = (): readonly SeatBindingProjectionSession[] => {
  const set = setOf();
  return [
    {
      sessionId: "session-422",
      groups: set.entries.slice(0, 3).map((entry) => ({
        sessionId: "session-422",
        agent: entry.agent,
        model: entry.model,
      })),
    },
  ];
};

const verification = (): DispatchSeatVerification => {
  const payload = compareSeatBinding({
    ref: "GH-422",
    repository: "github.com/owner/repo",
    attemptId: "attempt-422",
    providerProfile: "delivery",
    verifiedAt: VERIFIED_AT,
    set: setOf(),
    sessions: sessions(),
  });
  return {
    basis: "recorded",
    verifiedAt: VERIFIED_AT,
    counts: payload.counts,
    entries: payload.entries,
  };
};

const statusData = () =>
  buildStatusData({
    ref: "GH-422",
    repository: "github.com/owner/repo",
    record: record(),
    probe: "live",
    seats: boundedLaneSeats(setOf().entries),
    seatVerification: verification(),
  });

describe("TC-SEATB-VIEW-001 the recorded lane's seats and verification", () => {
  test("the seat list is the 24-entry roster order with agent, seat, model and variable", () => {
    const data = statusData();
    expect(data.seats?.entries).toHaveLength(24);
    expect(data.seats?.truncation).toBeUndefined();
    const agents = (data.seats?.entries ?? []).map((entry) => entry.agent);
    expect(agents).toEqual([...agents].sort());
    for (const entry of data.seats?.entries ?? []) {
      expect(Object.keys(entry).sort()).toEqual(["agent", "model", "seat", "variable"]);
    }
  });

  test("the verification carries its basis, instant, counts and at most 64 entries", () => {
    const data = statusData();
    expect(data.seatVerification?.basis).toBe("recorded");
    expect(data.seatVerification?.verifiedAt).toBe(VERIFIED_AT);
    expect(data.seatVerification?.counts).toEqual({
      matched: 3,
      diverged: 0,
      unobserved: 0,
      unbound: 0,
    });
    expect(data.seatVerification?.entries.length).toBeLessThanOrEqual(64);
  });

  test("a walk-bound cut is disclosed on the status surface", () => {
    const base = verification();
    const data = buildStatusData({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      record: record(),
      probe: "live",
      seats: boundedLaneSeats(setOf().entries),
      seatVerification: {
        ...base,
        walkTruncation: { bound: 64, read: 64, omitted: 2 },
      },
    });
    expect(data.seatVerification?.walkTruncation).toEqual({ bound: 64, read: 64, omitted: 2 });
    const human = renderDispatchStatusText(data);
    expect(human).toContain("seatVerificationWalkTruncation=bound:64,read:64,omitted:2");
    // A complete read carries no member and renders exactly as before.
    expect(renderDispatchStatusText(statusData())).not.toContain("seatVerificationWalkTruncation");
  });

  test("the machine payload's new key set is exactly the declared DM-8 set", () => {
    const data = statusData();
    expect(Object.keys(data.seats ?? {}).sort()).toEqual(["entries"]);
    expect(Object.keys(data.seatVerification ?? {}).sort()).toEqual([
      "basis",
      "counts",
      "entries",
      "verifiedAt",
    ]);
    expect(Object.keys(data.seatVerification?.counts ?? {}).sort()).toEqual([
      "diverged",
      "matched",
      "unbound",
      "unobserved",
    ]);
    // No convenience member and no account figure anywhere in the payload.
    const serialised = JSON.stringify(data);
    expect(serialised).not.toMatch(/seatCount|cost|tokens|balance|quota|price/i);
  });

  test("the machine payload is the committed golden", () => {
    expect(JSON.parse(JSON.stringify(statusData()))).toEqual(
      JSON.parse(readFileSync(join(GOLDEN, "status-seats.json"), "utf8")),
    );
  });

  test("the human rendering is the committed golden, byte for byte", () => {
    expect(renderDispatchStatusText(statusData())).toBe(
      readFileSync(join(GOLDEN, "status-seats.txt"), "utf8"),
    );
  });

  test("two key-insertion orders render identical bytes", () => {
    const first = renderDispatchStatusText(statusData());
    const reversed = renderDispatchStatusText(
      buildStatusData({
        ref: "GH-422",
        repository: "github.com/owner/repo",
        record: record(),
        probe: "live",
        seats: boundedLaneSeats(setOf(reverseKeyOrder(readProfiles(ROOT))).entries),
        seatVerification: verification(),
      }),
    );
    expect(reversed).toBe(first);
  });

  test("a 40-agent roster truncates the list at 32 with the exact counted remainder", () => {
    const entries = Array.from({ length: 40 }, (_, index) => ({
      agent: `agent-${String(index).padStart(2, "0")}`,
      seat: `agent-${String(index).padStart(2, "0")}`,
      model: "provider/model",
      variable: `OC_JAISHIP_AGENT_AGENT_${String(index).padStart(2, "0")}_MODEL`,
    }));
    const seats = boundedLaneSeats(entries);
    // The specification's own stated bound, not a delivered constant.
    expect(SEATS_MAX_ENTRIES).toBe(32);
    expect(seats.entries).toHaveLength(32);
    expect(seats.truncation).toEqual({ kept: 32, omitted: 40 - 32 });
    expect(seats.entries[0]?.agent).toBe("agent-00");
    expect(seats.entries[31]?.agent).toBe("agent-31");
    const human = renderDispatchStatusText(
      buildStatusData({
        ref: "GH-422",
        repository: "github.com/owner/repo",
        record: record(),
        probe: "live",
        seats,
      }),
    );
    expect(human).toContain("seatsTruncation=kept:32,omitted:8");
    expect(human.split("\n").filter((line) => line.startsWith("seat "))).toHaveLength(32);
  });
});
