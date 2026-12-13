/**
 * GH-497 AC-04 (PROOF-04, TC-04) — no wave, no next wave and no started set
 * exceeds the configured lane cap, and the payload echoes the cap it used.
 */
import { describe, expect, test } from "bun:test";
import { computeDeliveryOrder } from "../../packages/core/src/domain/plan-overlap";

const entries = [
  { ref: "GH-401", declaration: "declared" as const, scope: { files: ["a.ts"] } },
  { ref: "GH-402", declaration: "declared" as const, scope: { files: ["b.ts"] } },
  { ref: "GH-403", declaration: "declared" as const, scope: { files: ["c.ts"] } },
  { ref: "GH-404", declaration: "declared" as const, scope: { files: ["d.ts"] } },
];

describe("AC-04 the lane cap bounds every suggested set", () => {
  test("at cap 1 every wave holds exactly one ref", () => {
    const data = computeDeliveryOrder({ entries, laneCap: 1 });
    expect(data.laneCap).toBe(1);
    expect(data.waves.map((wave) => wave.refs.length)).toEqual([1, 1, 1, 1]);
    expect(data.nextWave).toHaveLength(1);
  });

  test("at cap 3 the independent refs share a bounded wave", () => {
    const data = computeDeliveryOrder({ entries, laneCap: 3 });
    expect(data.waves[0]?.refs).toEqual(["GH-401", "GH-402", "GH-403"]);
    expect(data.waves[1]?.refs).toEqual(["GH-404"]);
    expect(data.waves.every((wave) => wave.refs.length <= 3)).toBe(true);
    expect(data.nextWave.length).toBeLessThanOrEqual(3);
  });

  test("a non-positive or fractional cap reads as the configured floor of one", () => {
    expect(computeDeliveryOrder({ entries, laneCap: 0 }).laneCap).toBe(1);
    expect(computeDeliveryOrder({ entries, laneCap: -2 }).laneCap).toBe(1);
    expect(computeDeliveryOrder({ entries, laneCap: 1.5 }).laneCap).toBe(1);
  });
});
