/**
 * GH-422 F-6, DM-9, DM-4, DM-10, DEC-7, NFR-5, NFR-6 (TC-SEATB-VIEW-003).
 *
 * `lanes list` carries the bounded `seatBounds` summary — two integers and one
 * optional instant, no array member and no truncation — and `lanes show <ref>`
 * alone carries the per-seat list (bounded at 32, the record's own counted
 * truncation) and the stored verification entries (at most 64). A member-less
 * population renders the delivered goldens byte for byte, and a lane carrying
 * one `diverged` and one `unbound` identity reads `diverged: 2`.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createLanesCommandDefinition } from "../../packages/cli/src/commands/lanes";
import { laneSeatFacts } from "../../packages/core/src/app/dispatch-seat-binding";
import { boundedLaneSeats } from "../../packages/core/src/contracts/dispatch";
import { QUEUE_MAX_HUMAN_LINES } from "../../packages/core/src/contracts/index";
import type {
  DispatchSeatBindingPayload,
  QueueLaneSeatFacts,
  QueueLanesData,
} from "../../packages/core/src/contracts/index";
import { foldLanes, renderLanesHuman } from "../../packages/core/src/domain/queue-lanes";
import { computeQueueSchedule } from "../../packages/core/src/domain/queue-precedence";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { DELIVERING, laneData, laneFacts } from "../fixtures/queue/lanes/harness";
import { makeFacts, REPO_A } from "../fixtures/queue/schedule/harness";
import { runProgram } from "../fixtures/queue-ready/harness";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const GOLDEN = join(ROOT, "tests/fixtures/queue/golden");
const REF = DELIVERING;
const VERIFIED_AT = "2026-12-01T00:00:00.000Z";

const setOf = () =>
  resolveSeatBindingSet({
    profiles: readProfiles(ROOT),
    profileName: "delivery",
    checkoutAgents: readdirSync(join(ROOT, ".opencode/agents"))
      .filter((entry) => entry.endsWith(".md"))
      .map((entry) => entry.slice(0, -3))
      .sort(),
    namePrefix: NAME_PREFIX,
  });

const bindingEntry = (agent: string, verdict: "matched" | "diverged" | "unbound") => {
  const binding = setOf().entries.find((entry) => entry.agent === agent);
  return {
    sessionId: "session-1",
    agent,
    seat: verdict === "unbound" ? null : (binding?.seat ?? null),
    bindingModel: verdict === "unbound" ? null : (binding?.model ?? null),
    recordedModel: verdict === "unbound" ? "deepseek/deepseek-flash" : "other/model",
    verdict,
  } as const;
};

const verificationRecord = (): DispatchSeatBindingPayload => ({
  ref: REF,
  repository: "github.com/owner/repo",
  attemptId: "attempt-1",
  providerProfile: "delivery",
  verifiedAt: VERIFIED_AT,
  basis: "recorded",
  entryCount: 2,
  entries: [bindingEntry("coder", "diverged"), bindingEntry("general", "unbound")],
  counts: { matched: 0, diverged: 1, unobserved: 0, unbound: 1 },
});

const facts = (): QueueLaneSeatFacts => {
  const computed = laneSeatFacts({
    seats: boundedLaneSeats(setOf().entries),
    newest: verificationRecord(),
  });
  if (computed === undefined) throw new Error("seat facts are absent");
  return computed;
};

const lanesWithSeats = (): QueueLanesData => {
  const input = laneFacts();
  const schedule = computeQueueSchedule(input.facts, { next: 20 });
  return foldLanes({
    schedule,
    economics: input.economics,
    degraded: input.degraded,
    seatFactsByLane: { [REF]: facts() },
  });
};

const programFor = (data: QueueLanesData) => ({
  commands: {
    lanes: createLanesCommandDefinition({ readLanes: () => ({ ok: true, data }) }),
  },
});

describe("TC-SEATB-VIEW-003 the bounded seat summary and the single-lane detail", () => {
  test("every lane carries seatBounds with two integers and an optional instant, no array", () => {
    const data = lanesWithSeats();
    const lane = data.lanes.find((entry) => entry.ref === REF);
    if (lane?.seatBounds === undefined) throw new Error("the seat bounds are absent");
    expect(Object.keys(lane.seatBounds).sort()).toEqual(["bound", "diverged", "verifiedAt"]);
    expect(lane.seatBounds.verifiedAt).toBe(VERIFIED_AT);
    // One `diverged` and one `unbound` identity are both differing identities.
    expect(lane.seatBounds.diverged).toBe(2);
    expect(lane.seatBounds.bound).toBe(setOf().entries.length);
    // No truncation member: the summary is bounded by construction.
    expect(JSON.stringify(lane.seatBounds)).not.toContain("truncation");
  });

  test("a truncated record discloses the entry cut beside the folded count", () => {
    // Sixty matched kept entries and twenty unbound groups beyond the cut: the
    // fold reads the kept entries, so `diverged` is a lower bound and the cut
    // itself must be visible on the summary line (review F-7).
    const kept = Array.from({ length: 64 }, (_, index) => ({
      sessionId: `session-${String(index)}`,
      agent: "coder",
      seat: "coder",
      bindingModel: "deepseek/deepseek-flash",
      recordedModel: "deepseek/deepseek-flash",
      verdict: "matched" as const,
    }));
    const newest: DispatchSeatBindingPayload = {
      ...verificationRecord(),
      entryCount: 80,
      entries: kept,
      counts: { matched: 64, diverged: 0, unobserved: 0, unbound: 16 },
      truncation: { omitted: 16, cap: 64 },
    };
    const computed = laneSeatFacts({ seats: boundedLaneSeats(setOf().entries), newest });
    if (computed === undefined) throw new Error("seat facts are absent");
    expect(computed.seatBounds.entriesOmitted).toBe(16);
    expect(computed.seatBounds.diverged).toBe(0);
    // The whole pass says 16 unbound groups; the summary's fold cannot see them.
    expect(computed.seatVerification?.counts.unbound).toBe(16);
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const data = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      seatFactsByLane: { [REF]: computed },
    });
    expect(renderLanesHuman(data)).toContain("entriesOmitted:16");
    // The newest record's walk cut rides the same detail block.
    const withWalk = laneSeatFacts({
      seats: boundedLaneSeats(setOf().entries),
      newest: { ...newest, walkTruncation: { bound: 1024, read: 1024, omitted: 5 } },
    });
    if (withWalk === undefined) throw new Error("seat facts are absent");
    const cut = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      seatFactsByLane: { [REF]: withWalk },
    });
    expect(renderLanesHuman(cut)).toContain("seatWalkTruncation");
    expect(JSON.stringify(cut.lanes[0]?.seatVerification)).toContain('"omitted":5');
  });

  test("the detail is on the show form only", async () => {
    const list = await runProgram(["lanes", "list", "--json"], programFor(lanesWithSeats()));
    expect(list.exitCode).toBe(0);
    const listed = JSON.parse(list.stdout).data;
    for (const lane of listed.lanes) {
      expect(lane.seatVerification).toBeUndefined();
      expect(lane.seats).toBeUndefined();
    }
    const show = await runProgram(["lanes", "show", REF, "--json"], programFor(lanesWithSeats()));
    expect(show.exitCode).toBe(0);
    const shown = JSON.parse(show.stdout).data;
    const lane = shown.lanes[0];
    expect(lane.seats.entries).toHaveLength(setOf().entries.length);
    expect(lane.seats.entries[0]).toEqual(setOf().entries[0] as never);
    expect(lane.seatVerification.entries.length).toBeLessThanOrEqual(64);
    expect(lane.seatVerification.counts).toEqual({
      matched: 0,
      diverged: 1,
      unobserved: 0,
      unbound: 1,
    });
  });

  test("a record carrying 32 entries renders exactly those rows and its own remainder", () => {
    const entries = Array.from({ length: 32 }, (_, index) => ({
      agent: `agent-${String(index).padStart(2, "0")}`,
      seat: `agent-${String(index).padStart(2, "0")}`,
      model: "provider/model",
      variable: `OC_JAISHIP_AGENT_AGENT_${String(index).padStart(2, "0")}_MODEL`,
    }));
    const seats = boundedLaneSeats(entries);
    const computed = laneSeatFacts({
      seats: {
        entries: seats.entries,
        truncation: { kept: 32, omitted: 8 },
      },
      newest: verificationRecord(),
    });
    if (computed === undefined) throw new Error("seat facts are absent");
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const data = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      seatFactsByLane: { [REF]: computed },
    });
    const lane = data.lanes.find((entry) => entry.ref === REF);
    if (lane === undefined) throw new Error("the lane is absent");
    // `bound` states the seats the record says the lane binds.
    expect(lane.seatBounds?.bound).toBe(40);
    expect(lane.seats?.entries).toHaveLength(32);
    expect(lane.seats?.truncation).toEqual({ kept: 32, omitted: 8 });
    const human = renderLanesHuman(data);
    expect(human).toContain(`seatsTruncation ${REF} kept:32,omitted:8`);
    expect(human.split("\n").filter((line) => line.startsWith(`seat ${REF} `))).toHaveLength(32);
  });

  test("the full-roster show emits the differing verdict before the matched ones", () => {
    const entries = setOf().entries;
    const verification: DispatchSeatBindingPayload = {
      ref: REF,
      repository: "github.com/owner/repo",
      attemptId: "attempt-full",
      providerProfile: "delivery",
      verifiedAt: VERIFIED_AT,
      basis: "recorded",
      entryCount: entries.length,
      // Roster order, the LAST seat differing: without the differing-first
      // emission the budget replaces that line with `+more`.
      entries: entries.map((entry) => ({
        sessionId: `session-${entry.agent}`,
        agent: entry.agent,
        seat: entry.seat,
        bindingModel: entry.model,
        recordedModel: entry.agent === "toolsmith" ? "other/model" : entry.model,
        verdict: entry.agent === "toolsmith" ? ("diverged" as const) : ("matched" as const),
      })),
      counts: { matched: entries.length - 1, diverged: 1, unobserved: 0, unbound: 0 },
    };
    const computed = laneSeatFacts({
      seats: boundedLaneSeats(entries),
      newest: verification,
    });
    if (computed === undefined) throw new Error("seat facts are absent");
    const input = laneFacts();
    const schedule = computeQueueSchedule(input.facts, { next: 20 });
    const data = foldLanes({
      schedule,
      economics: input.economics,
      degraded: input.degraded,
      seatFactsByLane: { [REF]: computed },
    });
    const human = renderLanesHuman(data);
    const lines = human.split("\n").filter((line) => line !== "");
    expect(lines.length).toBeLessThanOrEqual(QUEUE_MAX_HUMAN_LINES);
    expect(lines).toContain("+more");
    const verdictLines = lines.filter((line) => line.startsWith(`seatVerdict ${REF} `));
    expect(verdictLines.length).toBeGreaterThan(0);
    // The differing seat is emitted first, so the cut never hides it.
    expect(verdictLines[0]).toContain("agent=toolsmith");
    expect(verdictLines[0]).toContain("verdict=diverged");
    expect(human).toContain("agent=toolsmith");
  });

  test("a member-less population keeps the delivered list table and shows no per-seat line", async () => {
    const data = laneData();
    const run = await runProgram(["lanes", "list"], programFor(data));
    expect(run.exitCode).toBe(0);
    expect(run.stdout).toBe(readFileSync(join(GOLDEN, "lanes-list.txt"), "utf8"));
    const machine = await runProgram(["lanes", "list", "--json"], programFor(data));
    expect(JSON.parse(machine.stdout)).toEqual(
      JSON.parse(readFileSync(join(GOLDEN, "lanes-list.json"), "utf8")),
    );
    // The list table carries no per-seat line and no summary member.
    expect(run.stdout).not.toContain("seat ");
    expect(machine.stdout).not.toContain("seatBounds");
  });

  test("the single-lane form of a member-less population keeps its golden", async () => {
    const data = laneData();
    const human = await runProgram(["lanes", "show", REF], programFor(data));
    expect(human.exitCode).toBe(0);
    expect(human.stdout).toBe(readFileSync(join(GOLDEN, "lanes-show.txt"), "utf8"));
    const machine = await runProgram(["lanes", "show", REF, "--json"], programFor(data));
    expect(JSON.parse(machine.stdout)).toEqual(
      JSON.parse(readFileSync(join(GOLDEN, "lanes-show.json"), "utf8")),
    );
  });

  test("a 30-lane table stays inside its human caps with a counted marker", () => {
    const specs = Array.from({ length: 30 }, (_, index) => ({
      ref: `GH-${String(500 + index)}`,
      repository: REPO_A,
      priority: index + 1,
    }));
    const facts = makeFacts(specs);
    const schedule = computeQueueSchedule(facts, { next: 20 });
    const data = foldLanes({ schedule, economics: {}, degraded: [] });
    expect(data.lanes).toHaveLength(30);
    const human = renderLanesHuman(data);
    const lines = human.split("\n").filter((line) => line !== "");
    // The header plus one line per lane, inside the declared human bound.
    expect(lines).toHaveLength(31);
    expect(lines.filter((line) => line === "+more")).toHaveLength(0);
    // No per-seat line and no partial row.
    expect(human).not.toContain("seat ");
    for (const line of lines.slice(1)) {
      expect(line).toMatch(/^GH-\d+ /);
    }
  });
});
