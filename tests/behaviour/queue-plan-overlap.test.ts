/**
 * GH-497 AC-01 (PROOF-01, TC-01) — `queue plan --overlap` through the real edge
 * composition: the payload, the bounded human render, and the refusals.
 */
import { describe, expect, test } from "bun:test";
import type { PlanScope } from "../../packages/core/src/contracts";
import { computeDeliveryOrder } from "../../packages/core/src/domain/plan-overlap";
import { createQueueEdgeHarness } from "../fixtures/queue/cli/harness";

const SCOPES: Readonly<Record<string, PlanScope>> = {
  "GH-320": { files: ["packages/core/src/a.ts"] },
  "GH-321": { files: ["packages/core/src/a.ts", "packages/core/src/b.ts"] },
  "GH-310": { files: ["doc/spec/features/feature-probe.md"] },
};

const overlapRead = (refs: readonly string[]) => ({
  ok: true as const,
  data: computeDeliveryOrder({
    entries: refs.map((ref) => ({
      ref,
      declaration: SCOPES[ref] === undefined ? ("missing" as const) : ("declared" as const),
      scope: SCOPES[ref] ?? {},
    })),
    laneCap: 2,
  }),
});

const json = (text: string): Record<string, unknown> => JSON.parse(text) as Record<string, unknown>;

describe("TC-01 queue plan --overlap reports the matrix and the order", () => {
  test("the machine payload carries the schema, the matrix and the waves", async () => {
    const harness = createQueueEdgeHarness("overlap-read", {
      overrides: { readOverlap: overlapRead },
    });
    try {
      const run = await harness.run(["queue", "plan", "--overlap", "GH-320", "GH-321", "--json"]);
      expect(run.exitCode).toBe(0);
      const data = json(run.stdout).data as Record<string, unknown>;
      expect(data.schemaVersion).toBe("delivery.queue-overlap.v1");
      expect(data.laneCap).toBe(2);
      expect((data.matrix as unknown[]).length).toBe(1);
      expect((data.order as { ref: string }[]).map((step) => step.ref)).toEqual([
        "GH-320",
        "GH-321",
      ]);
      expect(data.nextWave).toEqual(["GH-320"]);
    } finally {
      harness.dispose();
    }
  });

  test("the human render names the order, the waves and the next wave", async () => {
    const harness = createQueueEdgeHarness("overlap-human", {
      overrides: { readOverlap: overlapRead },
    });
    try {
      const run = await harness.run(["queue", "plan", "--overlap", "GH-320", "GH-321", "GH-310"]);
      expect(run.exitCode).toBe(0);
      expect(run.stdout).toContain("overlap refs=3");
      expect(run.stdout).toContain("wave 0: GH-310, GH-320 (independent)");
      expect(run.stdout).toContain("wave 1: GH-321 (serialized-after)");
      expect(run.stdout).toContain("surface-map=unreadable");
      expect(run.stdout).toContain("shared: packages/core/src/a.ts (GH-320, GH-321)");
      expect(run.stdout).toContain("next: GH-310, GH-320");
    } finally {
      harness.dispose();
    }
  });

  test("a composition with no overlap read refuses rather than answering an empty success", async () => {
    const harness = createQueueEdgeHarness("overlap-absent");
    try {
      const run = await harness.run(["queue", "plan", "--overlap", "GH-320", "--json"]);
      expect(run.exitCode).toBe(1);
      const error = json(run.stdout).error as Record<string, unknown>;
      expect(error.code).toBe("fallback.invocation");
      expect(String(error.summary)).toContain("overlap-unavailable");
    } finally {
      harness.dispose();
    }
  });

  test("the form's grammar is refused before any read", async () => {
    const calls: (readonly string[])[] = [];
    const harness = createQueueEdgeHarness("overlap-grammar", {
      overrides: {
        readOverlap: (refs) => {
          calls.push(refs);
          return overlapRead(refs);
        },
      },
    });
    try {
      for (const argv of [
        ["queue", "plan", "--overlap", "--next", "3"],
        ["queue", "plan", "--overlap", "not-a-ref"],
        ["queue", "plan", "--overlap", "GH-320", "GH-320"],
        ["queue", "plan", "--overlap", "GH-320", "--ref", "GH-320"],
      ]) {
        const run = await harness.run([...argv, "--json"]);
        expect(run.exitCode).toBe(1);
      }
      expect(calls).toEqual([]);
    } finally {
      harness.dispose();
    }
  });
});
