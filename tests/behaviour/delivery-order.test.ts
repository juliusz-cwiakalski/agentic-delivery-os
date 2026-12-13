/**
 * GH-497 AC-01, AC-02 (PROOF-01, PROOF-02; TC-01, TC-02) — the declared-path
 * overlap read and the delivery order.
 *
 * Five or more synthetic contracts prove the ordering: non-overlapping changes
 * share a wave, overlapping changes are serialized with the reason the pairwise
 * engine recorded, a folder declaration covers the file inside it, and two runs
 * over the same contracts return byte-identical data.
 */
import { describe, expect, test } from "bun:test";
import type { PlanScope, QueueOverlapData } from "../../packages/core/src/contracts";
import {
  computeDeliveryOrder,
  type DeliveryOrderEntryInput,
} from "../../packages/core/src/domain/plan-overlap";

const declared = (ref: string, scope: PlanScope): DeliveryOrderEntryInput => ({
  ref,
  declaration: "declared",
  scope,
});

/** Six synthetic refs: two overlap pairs and two independent refs. */
const entries: readonly DeliveryOrderEntryInput[] = [
  declared("GH-101", { files: ["packages/core/src/a.ts"] }),
  declared("GH-102", { files: ["packages/core/src/b.ts"] }),
  declared("GH-103", { files: ["packages/core/src/a.ts"] }),
  declared("GH-104", { folders: ["packages/cli/src/commands"] }),
  declared("GH-105", { files: ["packages/cli/src/commands/queue.ts"] }),
  declared("GH-106", { files: ["doc/spec/features/feature-probe.md"] }),
];

const row = (data: QueueOverlapData, a: string, b: string) => {
  const found = data.matrix.find(
    (candidate) =>
      (candidate.a === a && candidate.b === b) || (candidate.a === b && candidate.b === a),
  );
  if (found === undefined) throw new Error(`no matrix row for ${a} ${b}`);
  return found;
};

const waveOf = (data: QueueOverlapData, ref: string): number => {
  const step = data.order.find((candidate) => candidate.ref === ref);
  if (step === undefined) throw new Error(`no order step for ${ref}`);
  return step.wave;
};

describe("AC-01 the overlap read reports the matrix, shared files and flags", () => {
  test("one row per unordered pair names the verdict and every shared path", () => {
    const data = computeDeliveryOrder({ entries, laneCap: 2 });
    expect(data.matrix).toHaveLength((entries.length * (entries.length - 1)) / 2);
    expect(row(data, "GH-101", "GH-102").verdict).toBe("parallel");
    const overlapping = row(data, "GH-101", "GH-103");
    expect(overlapping.verdict).toBe("run-in-sequence");
    expect(overlapping.sharedPaths).toEqual(["packages/core/src/a.ts"]);
    expect(overlapping.ordering).toBe("GH-101-before-GH-103");
    expect(overlapping.reason).toBe("shared-paths");
    // A folder declaration covers the file inside it.
    const covered = row(data, "GH-104", "GH-105");
    expect(covered.verdict).toBe("run-in-sequence");
    expect(covered.sharedPaths).toEqual(["packages/cli/src/commands/queue.ts"]);
  });

  test("the shared-files list names each path with the refs that declare it", () => {
    const data = computeDeliveryOrder({ entries, laneCap: 2 });
    expect(data.sharedFiles).toEqual([
      { path: "packages/cli/src/commands/queue.ts", refs: ["GH-104", "GH-105"] },
      { path: "packages/core/src/a.ts", refs: ["GH-101", "GH-103"] },
    ]);
  });

  test("a protected path, the repository configuration and a shared contract raise their flags", () => {
    const data = computeDeliveryOrder({
      entries: [
        declared("GH-201", {
          files: [".opencode/agents/pm.md", ".jaiship/config.yaml"],
        }),
        declared("GH-202", { files: ["packages/core/src/contracts/queue.ts"] }),
        declared("GH-203", { files: ["packages/core/src/contracts/queue.ts"] }),
      ],
      laneCap: 2,
      patterns: {
        protected: [".opencode/agents/**"],
        contract: ["packages/core/src/contracts/**"],
      },
    });
    const protectedFlag = data.conflictFlags.find((flag) => flag.flag === "protected-path");
    expect(protectedFlag?.refs).toEqual(["GH-201"]);
    expect(protectedFlag?.paths).toEqual([".opencode/agents/pm.md"]);
    const configFlag = data.conflictFlags.find((flag) => flag.flag === "config");
    expect(configFlag?.refs).toEqual(["GH-201"]);
    expect(configFlag?.paths).toEqual([".jaiship/config.yaml"]);
    const contractFlag = data.conflictFlags.find((flag) => flag.flag === "shared-contract");
    expect(contractFlag?.refs).toEqual(["GH-202", "GH-203"]);
    expect(contractFlag?.paths).toEqual(["packages/core/src/contracts/queue.ts"]);
    expect(data.entries.find((entry) => entry.ref === "GH-201")?.flags).toEqual([
      "protected-path",
      "config",
    ]);
  });
});

describe("AC-02 the order is deterministic and the waves respect independence", () => {
  test("non-overlapping refs share a wave and overlapping refs are serialized", () => {
    const data = computeDeliveryOrder({ entries, laneCap: 2 });
    // Ties break by canonical ref text: the contract projection carries no interactions.
    expect(data.order.map((step) => step.ref)).toEqual([
      "GH-101",
      "GH-102",
      "GH-103",
      "GH-104",
      "GH-105",
      "GH-106",
    ]);
    expect(waveOf(data, "GH-101")).toBe(waveOf(data, "GH-102"));
    expect(waveOf(data, "GH-103")).not.toBe(waveOf(data, "GH-101"));
    expect(waveOf(data, "GH-105")).not.toBe(waveOf(data, "GH-104"));
    const serialized = data.order.find((step) => step.ref === "GH-103");
    expect(serialized?.reason).toBe("serialized-after");
    expect(serialized?.after).toEqual(["GH-101"]);
    expect(data.waves.map((wave) => wave.refs)).toEqual([
      ["GH-101", "GH-102"],
      ["GH-103", "GH-104"],
      ["GH-105", "GH-106"],
    ]);
    // A wave holding a serialized ref is never reported as independent (RFIND-01).
    expect(data.waves[1]?.reason).toBe("serialized-after");
    expect(data.waves[0]?.reason).toBe("independent");
    expect(data.nextWave).toEqual(["GH-101", "GH-102"]);
  });

  test("two runs over the same contracts return byte-identical data", () => {
    const first = computeDeliveryOrder({ entries, laneCap: 2 });
    const second = computeDeliveryOrder({ entries: [...entries].reverse(), laneCap: 2 });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  test("the payload carries the delivered schema identity and the cap it respected", () => {
    const data = computeDeliveryOrder({ entries, laneCap: 2 });
    expect(data.schemaVersion).toBe("delivery.queue-overlap.v1");
    expect(data.laneCap).toBe(2);
    expect(data.truncated).toBe(false);
    // The surface-map read is disclosed, never assumed (RFIND-05).
    expect(data.surfaceMap).toBe("unreadable");
    expect(computeDeliveryOrder({ entries, laneCap: 2, surfaceMap: "read" }).surfaceMap).toBe(
      "read",
    );
  });
});
