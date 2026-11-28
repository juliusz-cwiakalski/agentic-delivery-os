/** GH-412 TC-SYNCTAIL-010 — per invocation bounds and the human answer bounds. */
import { describe, expect, test } from "bun:test";
import { runLaneSync } from "../../packages/core/src/app/dispatch-lane-sync";
import { renderSyncText } from "../../packages/cli/src/output/sync-text";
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
