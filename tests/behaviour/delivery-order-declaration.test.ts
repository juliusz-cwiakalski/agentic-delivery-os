/**
 * GH-497 AC-03 (PROOF-03, TC-03) — a missing, unreadable or empty declaration
 * is reported and serialized alone; it is never treated as no-overlap.
 */
import { describe, expect, test } from "bun:test";
import { computeDeliveryOrder } from "../../packages/core/src/domain/plan-overlap";

const read = computeDeliveryOrder({
  entries: [
    { ref: "GH-301", declaration: "declared", scope: { files: ["packages/core/src/a.ts"] } },
    { ref: "GH-302", declaration: "missing", scope: {} },
    { ref: "GH-303", declaration: "unreadable", scope: {} },
    { ref: "GH-304", declaration: "declared", scope: {} },
    { ref: "GH-305", declaration: "declared", scope: { files: ["packages/core/src/b.ts"] } },
  ],
  laneCap: 4,
});

const row = (a: string, b: string) => {
  const found = read.matrix.find(
    (candidate) =>
      (candidate.a === a && candidate.b === b) || (candidate.a === b && candidate.b === a),
  );
  if (found === undefined) throw new Error(`no row for ${a} ${b}`);
  return found;
};

describe("AC-03 an absent declaration is reported, never treated as disjoint", () => {
  test("a ref with no declaration is missing, a broken one is unreadable, and an empty one is missing", () => {
    expect(read.entries).toEqual([
      {
        ref: "GH-301",
        declaration: "declared",
        declaredPaths: ["packages/core/src/a.ts"],
        flags: [],
      },
      { ref: "GH-302", declaration: "missing", declaredPaths: [], flags: [] },
      { ref: "GH-303", declaration: "unreadable", declaredPaths: [], flags: [] },
      { ref: "GH-304", declaration: "missing", declaredPaths: [], flags: [] },
      {
        ref: "GH-305",
        declaration: "declared",
        declaredPaths: ["packages/core/src/b.ts"],
        flags: [],
      },
    ]);
  });

  test("an undeclared ref's pair verdict is unknown, never parallel", () => {
    for (const ref of ["GH-302", "GH-303", "GH-304"]) {
      expect(row("GH-301", ref).verdict).toBe("unknown");
      expect(row(ref, "GH-305").verdict).toBe("unknown");
    }
    expect(row("GH-301", "GH-305").verdict).toBe("parallel");
  });

  test("each undeclared ref occupies its own wave and carries a finding", () => {
    for (const ref of ["GH-302", "GH-303", "GH-304"]) {
      const waves = read.waves.filter((wave) => wave.refs.includes(ref));
      expect(waves).toHaveLength(1);
      expect(waves[0]?.refs).toEqual([ref]);
    }
    const missing = read.findings.filter(
      (finding) => finding.code === "delivery.order.declaration-missing",
    );
    expect(missing.map((finding) => finding.ref)).toEqual(["GH-302", "GH-304"]);
    const unreadable = read.findings.filter(
      (finding) => finding.code === "delivery.order.declaration-unreadable",
    );
    expect(unreadable.map((finding) => finding.ref)).toEqual(["GH-303"]);
    for (const finding of read.findings) expect(finding.detail.length).toBeGreaterThan(0);
  });

  test("the declared order still suggests only readable waves", () => {
    expect(read.nextWave).toEqual(["GH-301", "GH-305"]);
    const undeclared = read.order.filter((step) => step.reason !== "independent");
    expect(undeclared.map((step) => step.ref)).toEqual(["GH-302", "GH-303", "GH-304"]);
  });
});
