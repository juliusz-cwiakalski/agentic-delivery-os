/**
 * GH-593 TC-06 host-facts reader probes — the shared host-wide/process-tree
 * CPU-time and memory reader moves under real spawned child CPU work for both
 * the main-thread and worker-thread sampler paths (DEC-12).
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  createNodeResourceHostFactsReader,
  createResourceSampler,
} from "../../packages/adapters/src/host/index";
import type { ResourceSampleRecord } from "../../packages/core/src/contracts/index";

describe("GH-593 TC-06 host-wide facts reader under real spawned child CPU work", () => {
  test("host-wide facts reader moves under real spawned child CPU work", () => {
    const reader = createNodeResourceHostFactsReader();
    const before = reader();
    expect(before).toBeDefined();
    if (before === undefined) return;
    const child = spawnSync(
      process.execPath,
      [
        "-e",
        "const end = Date.now() + 600; let spins = 0; while (Date.now() < end) { spins += 1; } if (spins <= 0) process.exit(1);",
      ],
      { encoding: "utf8", timeout: 15_000 },
    );
    expect(child.status).toBe(0);
    const after = reader();
    expect(after).toBeDefined();
    if (after === undefined) return;
    expect(after.cpuTimeTotalMs - before.cpuTimeTotalMs).toBeGreaterThan(50);
    expect(after.memoryUsedBytes).toBeGreaterThanOrEqual(0);
  }, 30_000);

  test("the worker-thread host facts reader moves under real spawned child CPU work", () => {
    const samples: ResourceSampleRecord[] = [];
    const sampler = createResourceSampler({
      intervalMs: 60_000,
      nowMs: () => Date.now(),
      readHostFacts: createNodeResourceHostFactsReader(),
      append: (record) => {
        samples.push(record);
        return { ok: true };
      },
      enabled: true,
      workerThread: true,
    });
    try {
      sampler.beginSpan(Date.now());
      const child = spawnSync(
        process.execPath,
        [
          "-e",
          "const end = Date.now() + 600; let spins = 0; while (Date.now() < end) { spins += 1; } if (spins <= 0) process.exit(1);",
        ],
        { encoding: "utf8", timeout: 15_000 },
      );
      expect(child.status).toBe(0);
      const sample = sampler.sampleNow();
      expect(sample).toBeDefined();
      expect(sample?.cpuTimeDeltaMs ?? 0).toBeGreaterThan(50);
      expect(samples.length).toBeGreaterThan(0);
      expect(sampler.stats().failures).toBe(0);
    } finally {
      sampler.endSpan(Date.now());
      sampler.stop();
    }
  }, 30_000);
});
