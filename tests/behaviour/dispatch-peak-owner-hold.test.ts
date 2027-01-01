/**
 * TC-PEAK-021 — an active owner hold changes nothing about the watch: the lane
 * still parks, the hold writes no park record, and the resume waits for the
 * hold to clear with the park record byte-unchanged (GH-413 F-11, AC-F11-1).
 */
import { describe, expect, test } from "bun:test";
import { createPeakScenario } from "../fixtures/dispatch/golden/harness";
import { atUtcHour, RULES_BY_PROFILE } from "../fixtures/provider/profile/gh413-rules";

describe("TC-PEAK-021 the owner hold does not change the watch or the park", () => {
  test("the lane parks under the hold and resumes once the hold clears", async () => {
    const untilMs = atUtcHour(10);
    let peakRef: { readonly clock: { nowMs: () => number } } | undefined;
    const { peak, scenario } = createPeakScenario({
      label: "gh413-owner-hold",
      startMs: atUtcHour(6, 30),
      rules: { ...RULES_BY_PROFILE },
      nomination: "delivery",
      holdActive: () => (peakRef === undefined ? true : peakRef.clock.nowMs() < untilMs + 60_000),
    });
    peakRef = peak;
    try {
      const run = await scenario.invoke(["dispatch", "GH-413", "--json"]);
      expect(run.exit).toBe(0);
      const parked = peak.parks.filter((park) => park.recoveryState === "parked");
      expect(parked).toHaveLength(1);
      const recovered = peak.parks.find((park) => park.recoveryState === "recovered");
      expect(recovered).toBeDefined();
      // The hold wrote no park of its own: one parked and one recovered record.
      expect(peak.parks).toHaveLength(2);
      expect(Date.parse(recovered?.recoveredAt ?? "")).toBeGreaterThanOrEqual(untilMs + 60_000);
      expect(peak.resumed()).toBe(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

// ===========================================================================
// GH-557 — an `owner-hold` park is the operator's to close only: no automatic
// resume routing sees it, no occupancy answer routes it to a window end, and
// every automatic pass leaves the record byte-unchanged until the operator's
// explicit resume.
// ===========================================================================
import {
  evaluateDispatchPeakResume,
  standingPeakPark,
} from "../../packages/core/src/app/dispatch-peak-pause";
import type { QueueParkRecord } from "../../packages/core/src/contracts/index";

const ownerHoldPark = (overrides: Partial<QueueParkRecord> = {}): QueueParkRecord => ({
  schema: "delivery.queue.park.v1",
  ref: "GH-5601",
  repository: "github.com/example/repo",
  cause: "owner-hold",
  conditionType: "preemption",
  condition: { type: "preemption" },
  recheckMs: 60_000,
  evaluatedAt: "2027-01-05T03:00:00.000Z",
  recoveryState: "parked",
  recordedAt: "2027-01-05T03:00:00.000Z",
  stoppedAt: "2027-01-05T03:00:00.000Z",
  preservation: "preserved",
  episodeId: "pause-owner-hold-GH-5601-e1",
  ...overrides,
});

describe("GH-557 no automatic path closes an owner-hold park", () => {
  test("the window-end resume routing answers none for a standing owner-hold park", async () => {
    const park = ownerHoldPark();
    const outcome = await evaluateDispatchPeakResume({
      ref: park.ref,
      parks: () => [park],
      rulesFor: () => undefined,
      nowMs: Date.parse("2028-01-01T00:00:00.000Z"),
      nowIso: () => "2028-01-01T00:00:00.000Z",
      holdActive: () => false,
      sessionRef: "ses-oh-1",
      branch: "main-tools",
      restartCount: 0,
      restartBound: 3,
      economics: { prefillCost: null, uniqueProgress: null },
      resumeSession: async () => true,
      reenter: async () => true,
      escalate: () => undefined,
    });
    expect(outcome.outcome).toBe("none");
  }, 30_000);

  test("the occupancy answer excludes the owner-hold park from the window-end set", () => {
    const park = ownerHoldPark();
    // The watch's occupancy covers the window-ended causes only; an
    // `owner-hold` park is never a resume subject.
    const maintenancePeer: QueueParkRecord = {
      ...park,
      ref: "GH-5602",
      cause: "maintenance",
      conditionType: "provider-window",
      condition: { type: "provider-window", expiresAt: "2027-01-05T04:00:00.000Z" },
      until: "2027-01-05T04:00:00.000Z",
      windowEnd: "2027-01-05T04:00:00.000Z",
    };
    expect(standingPeakPark([park, maintenancePeer], park.ref)).toBeUndefined();
    expect(standingPeakPark([park, maintenancePeer], maintenancePeer.ref)).toBeDefined();
  }, 30_000);
});
