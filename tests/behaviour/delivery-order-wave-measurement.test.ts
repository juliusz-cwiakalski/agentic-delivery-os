/**
 * GH-497 AC-08 (PROOF-08, TC-08) — a delivered wave follows the published order
 * and its merge-conflict rate is measured from the published conflict surface
 * and recorded for the retrospective.
 *
 * This change does not execute a parallel wave (the repository resolves
 * `lane.max-concurrent-lanes` to one); the test proves the rule and the payload
 * facts the measurement needs, and the recorded measurement lives in pm-notes.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { computeDeliveryOrder } from "../../packages/core/src/domain/plan-overlap";

const ROOT = process.cwd();

describe("AC-08 the wave measurement is stated and the payload exposes its facts", () => {
  test("the specification states the order-following and measurement rule", () => {
    const text = readFileSync(
      join(ROOT, "doc/spec/features/feature-delivery-order.md"),
      "utf8",
    ).replace(/\s+/g, " ");
    expect(text).toContain("delivery follows the published order");
    expect(text).toContain("merge-conflict rate");
    expect(text).toContain("pm-notes");
  });

  test("the payload carries the ordered steps, the waves and the shared files the rate is measured from", () => {
    const data = computeDeliveryOrder({
      entries: [
        { ref: "GH-701", declaration: "declared", scope: { files: ["a.ts"] } },
        { ref: "GH-702", declaration: "declared", scope: { files: ["a.ts"] } },
        { ref: "GH-703", declaration: "declared", scope: { files: ["b.ts"] } },
      ],
      laneCap: 2,
    });
    expect(data.order.map((step) => step.ref)).toEqual(["GH-701", "GH-702", "GH-703"]);
    expect(data.waves.length).toBeGreaterThan(0);
    expect(data.sharedFiles).toEqual([{ path: "a.ts", refs: ["GH-701", "GH-702"] }]);
    // The waves partition the published order, so a delivery that follows the
    // waves follows the order.
    expect(data.waves.flatMap((wave) => wave.refs).sort()).toEqual(
      data.order.map((step) => step.ref).sort(),
    );
  });
});
