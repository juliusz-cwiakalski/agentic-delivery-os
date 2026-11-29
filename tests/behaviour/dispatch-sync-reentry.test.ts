/** GH-412 TC-SYNCTAIL-012 — re-entry keyed on the answer's `consumed`. */
import { describe, expect, test } from "bun:test";
import { runLaneSync } from "../../packages/core/src/app/dispatch-lane-sync";
import { makeSyncPorts, syncFamilyRecord, SYNC_REF } from "../fixtures/dispatch/sync-harness";

describe("TC-SYNCTAIL-012 re-entry on a spent lane", () => {
  test("the up-to-date answer reads consumed true with no iteration", async () => {
    const { ports, calls } = makeSyncPorts({
      family: [syncFamilyRecord("synced", { iteration: 1 })],
      contained: true,
    });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({ outcome: "up-to-date", consumed: true });
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.merge).toBe(0);
  });

  test("a behind spent lane answers sync-budget-exhausted with no record", async () => {
    const { ports, calls } = makeSyncPorts({
      family: [syncFamilyRecord("synced", { iteration: 1 })],
      contained: false,
    });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "sync-budget-exhausted",
      consumed: true,
      recorded: false,
    });
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(0);
  });
});
