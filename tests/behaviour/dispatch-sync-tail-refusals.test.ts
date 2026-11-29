/** GH-412 TC-SYNCTAIL-003/005/006 — the refusal arms of the sync act. */
import { describe, expect, test } from "bun:test";
import { runLaneSync } from "../../packages/core/src/app/dispatch-lane-sync";
import { makeSyncPorts, SYNC_REF } from "../fixtures/dispatch/sync-harness";

describe("TC-SYNCTAIL-003 the merge is refused", () => {
  test("a precondition is merge.transaction-aborted with no record", async () => {
    const { ports, calls } = makeSyncPorts({ merge: "precondition" });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("merge.transaction-aborted");
    expect(calls.records).toHaveLength(0);
  });

  test("a conflict aborts with sorted paths and consumes nothing", async () => {
    const { ports, calls } = makeSyncPorts({ merge: "conflicted" });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "conflicted",
      paths: ["src/a.ts", "src/b.ts"],
      consumed: false,
    });
    expect(calls.records[0]?.iteration).toBeUndefined();
  });
});

describe("TC-SYNCTAIL-005/006 a refused fetch stops the tail", () => {
  test("the failed answer carries the closed cause and no baseHead", async () => {
    const { ports, calls } = makeSyncPorts({ fetch: "refused", fetchCause: "auth-rejected" });
    const result = await runLaneSync(ports, { ref: SYNC_REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      cause: "auth-rejected",
      consumed: false,
    });
    expect(result.data.laneSync.baseHead).toBeUndefined();
    expect(calls.records[0]?.baseHead).toBeUndefined();
  });
});
