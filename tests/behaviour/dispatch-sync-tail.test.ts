/** GH-412 TC-SYNCTAIL-001/002/007 — the tail's two paths and the check form. */
import { describe, expect, test } from "bun:test";
import { runLaneSync } from "../../packages/core/src/app/dispatch-lane-sync";
import { makeSyncPorts, SYNC_REF } from "../fixtures/dispatch/sync-harness";

describe("TC-SYNCTAIL-001 a never-synced up-to-date lane keeps today's tail", () => {
  test("consumed false, one record, no merge", async () => {
    const { ports, calls } = makeSyncPorts({ contained: true });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync.consumed).toBe(false);
    expect(result.data.laneSync.outcome).toBe("up-to-date");
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(1);
  });
});

describe("TC-SYNCTAIL-002 a behind lane performs one fetch and one merge", () => {
  test("synced with iteration 1 and consumed true", async () => {
    const { ports, calls } = makeSyncPorts({ contained: false });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({ outcome: "synced", iteration: 1, consumed: true });
    expect(calls.fetch).toBe(1);
    expect(calls.merge).toBe(1);
  });
});

describe("TC-SYNCTAIL-007 the check form never acts", () => {
  test("it fetches, merges, and records nothing", async () => {
    const { ports, calls } = makeSyncPorts({
      family: [],
    });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: true });
    expect(result.ok).toBe(true);
    expect(calls.fetch).toBe(0);
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(0);
  });
});
