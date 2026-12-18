/** GH-412 TC-SYNCTAIL-010 — per invocation bounds and the human answer bounds. */
import { describe, expect, test } from "bun:test";
import { renderSyncText } from "../../packages/cli/src/output/sync-text";
import { runLaneSync } from "../../packages/core/src/app/dispatch-lane-sync";
import { isDispatchLaneSyncRecord } from "../../packages/core/src/app/dispatch-ledger";
import { DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES } from "../../packages/core/src/contracts/index";
import { makeSyncPorts, SYNC_REF } from "../fixtures/dispatch/sync-harness";

describe("TC-SYNCTAIL-010 the tail's bounds", () => {
  test("one fetch and at most one merge per invocation", async () => {
    const { ports, calls } = makeSyncPorts({ contained: false });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    expect(calls.fetch).toBe(1);
    expect(calls.merge).toBe(1);
    expect(calls.records).toHaveLength(1);
  });

  test("the human form is at most 16 lines and 2 KiB", async () => {
    const { ports } = makeSyncPorts({ contained: false });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const text = renderSyncText(result.data);
    expect(text).toBeDefined();
    if (text === undefined) return;
    expect(text.split("\n").filter((line) => line.length > 0).length).toBeLessThanOrEqual(16);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(2048);
    expect(text).toContain("consumed=true");
  });
});

describe("GH-412 R66 the human conflicted answer names the total", () => {
  test("a truncated conflict renders pathsTotal beside the cut paths", async () => {
    const longPaths = Array.from(
      { length: 8 },
      (_, index) => `src/${"x".repeat(110)}-${String(index)}.ts`,
    );
    const { ports } = makeSyncPorts({
      contained: false,
      merge: "conflicted",
      conflictPaths: longPaths,
    });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const text = renderSyncText(result.data);
    expect(text).toBeDefined();
    if (text === undefined) return;
    expect(text).toContain("outcome=conflicted");
    expect(text).toContain("pathsTotal=8");
    expect(text).toContain("paths=");
    expect(text.split("\n").filter((line) => line.length > 0).length).toBeLessThanOrEqual(16);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(2048);
  });
});

describe("GH-576 TC-06 resolved fields and the human answer bounds", () => {
  test("a synced record keeps the largest whole resolved prefix within 1024 bytes", async () => {
    const entries = Array.from({ length: 12 }, (_, index) => ({
      path: `doc/spec/features/feature-${String(index).padStart(2, "0")}-${"y".repeat(40)}.md`,
      lines: ["last_updated", "related_changes"] as const,
    }));
    const { ports, calls } = makeSyncPorts({ contained: false, resolved: entries });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const record = calls.records[0];
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(record)).length).toBeLessThanOrEqual(
      DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES,
    );
    const sortedPaths = entries.map((entry) => entry.path).sort();
    const resolved = record.resolved ?? [];
    expect(resolved.length).toBeGreaterThan(0);
    expect(resolved.length).toBeLessThan(entries.length);
    expect(resolved.map((entry) => entry.path)).toEqual(sortedPaths.slice(0, resolved.length));
    expect(record.resolvedTotal).toBe(entries.length);
    expect(result.data.laneSync.resolved).toEqual(resolved);
    expect(result.data.laneSync.resolvedTotal).toBe(entries.length);
    const text = renderSyncText(result.data);
    expect(text).toBeDefined();
    if (text === undefined) return;
    expect(text).toContain("resolved=");
    expect(text).toContain(`resolvedTotal=${String(entries.length)}`);
    expect(text.split("\n").filter((line) => line.length > 0).length).toBeLessThanOrEqual(16);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(2048);
  });

  test("the zero-fit form keeps resolved [] and resolvedTotal, omits resolved= and fits bounds", async () => {
    const longPath = `doc/${"z".repeat(1200)}.md`;
    const { ports, calls } = makeSyncPorts({
      contained: false,
      resolved: [{ path: longPath, lines: ["related_changes"] }],
    });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const record = calls.records[0];
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
    expect(record.resolved).toEqual([]);
    expect(record.resolvedTotal).toBe(1);
    expect(result.data.laneSync.resolved).toEqual([]);
    expect(result.data.laneSync.resolvedTotal).toBe(1);
    const text = renderSyncText(result.data);
    expect(text).toBeDefined();
    if (text === undefined) return;
    expect(text).not.toContain("resolved=");
    expect(text).toContain("resolvedTotal=1");
    expect(text.split("\n").filter((line) => line.length > 0).length).toBeLessThanOrEqual(16);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(2048);
  });
});
