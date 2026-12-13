/**
 * GH-487 TC-22 (AC-22): the dual-run gate compares each split shard with the
 * pre-split archive by (kind, key, payload, checksum), reports every divergence
 * with its shard and record identity, and declares cutover eligible only on a
 * zero-divergence run.
 */
import { describe, expect, test } from "bun:test";
import { buildRecord } from "../../packages/core/src/state/ledger";
import { dualRunReport } from "../../packages/core/src/state/index";

const record = (kind: string, key: string, sequence: number) =>
  buildRecord(kind, key, sequence, { key });

describe("AC-22 the dual-run divergence gate", () => {
  test("a divergence names its shard and record; zero divergence is eligible", () => {
    const expected = [record("phase.transition", "phase.transitions:GH-487", 1)];
    const divergent = dualRunReport([
      {
        shard: "GH-487",
        actual: [
          buildRecord("phase.transition", "phase.transitions:GH-487", 1, { key: "changed" }),
        ],
        expected,
      },
    ]);
    expect(divergent.eligible).toBe(false);
    expect(divergent.divergences[0]).toMatchObject({
      shard: "GH-487",
      kind: "phase.transition",
      key: "phase.transitions:GH-487",
    });

    const extra = dualRunReport([
      { shard: "group", actual: [record("queue.park", "queue.park:1", 1)], expected: [] },
    ]);
    expect(extra.eligible).toBe(false);
    expect(extra.divergences[0]?.reason).toBe("extra");

    const clean = dualRunReport([{ shard: "GH-487", actual: expected, expected }]);
    expect(clean.eligible).toBe(true);
    expect(clean.divergences).toEqual([]);
  });
});
