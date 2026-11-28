/** GH-412 TC-SYNCTAIL-008 — the `sync` answer contract. */
import { describe, expect, test } from "bun:test";
import { createSyncCommandDefinition } from "../../packages/cli/src/commands/sync";
import {
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  type SyncCommandData,
} from "../../packages/core/src/contracts/index";
import type { LaneSyncResult } from "../../packages/core/src/app/dispatch-lane-sync";

const data = (
  outcome: SyncCommandData["laneSync"]["outcome"],
  extra: Partial<SyncCommandData["laneSync"]> = {},
): SyncCommandData => ({
  ref: "GH-412",
  repository: "github.com/acme/widgets",
  laneSync: {
    outcome,
    branch: "feat/GH-412/x",
    consumed:
      outcome === "up-to-date" || outcome === "synced" || outcome === "sync-budget-exhausted",
    recorded: outcome === "up-to-date" || outcome === "synced",
    ...extra,
  },
});

const invocation = (positionals: readonly string[], flags: Record<string, string | true> = {}) =>
  ({ command: "sync", argv: [], positionals, flags, brand: {} as never }) as never;

describe("TC-SYNCTAIL-008 the sync answer contract", () => {
  test("the five answer values and no CI member", () => {
    expect([...DISPATCH_LANE_SYNC_ANSWER_OUTCOMES]).toHaveLength(5);
    for (const outcome of DISPATCH_LANE_SYNC_ANSWER_OUTCOMES) {
      const result: LaneSyncResult = { ok: true, data: data(outcome) };
      if (result.ok) {
        expect(Object.hasOwn(result.data.laneSync, "ci")).toBe(false);
        expect(Object.hasOwn(result.data.laneSync, "ciVerdict")).toBe(false);
      }
    }
  });

  test("exit 0 for up-to-date and synced; 1 for the three refusals", () => {
    const definition = createSyncCommandDefinition({
      run: () => ({ ok: true, data: data("synced") }),
    });
    const projection = definition.exitProjection as (value: unknown) => string;
    expect(projection(data("synced"))).toBe("success");
    expect(projection(data("up-to-date"))).toBe("success");
    expect(projection(data("conflicted"))).toBe("user-validation");
    expect(projection(data("failed"))).toBe("user-validation");
    expect(projection(data("sync-budget-exhausted"))).toBe("user-validation");
  });

  test("grammar: one positional, a malformed ref refused before any run", async () => {
    let called = 0;
    const definition = createSyncCommandDefinition({
      run: () => {
        called += 1;
        return { ok: true, data: data("synced") };
      },
    });
    const missing = (await definition.handler(invocation([]))) as { error?: { code?: string } };
    expect(missing.error?.code).toBe("input.value.rejected");
    const malformed = (await definition.handler(invocation(["nope"]))) as {
      error?: { code?: string };
    };
    expect(malformed.error?.code).toBe("input.value.rejected");
    expect(called).toBe(0);
  });

  test("the check form passes --check through", async () => {
    let seen: { ref: string; check: boolean } | undefined;
    const definition = createSyncCommandDefinition({
      run: (input) => {
        seen = input;
        return { ok: true, data: data("up-to-date") };
      },
    });
    await definition.handler(invocation(["GH-412"], { "--check": true }));
    expect(seen).toEqual({ ref: "GH-412", check: true });
  });
});

describe("GH-412 R43 the check form is parser-level", () => {
  test("`sync <ref> --check` reaches the use case with check true", async () => {
    const { createSyncCommandDefinition } = await import("../../packages/cli/src/commands/sync");
    const { runCli } = await import("../../packages/cli/src/index");
    const { resolveBrandIdentity } = await import("../../packages/core/src/branding");
    const seen: { check?: boolean } = {};
    const definition = createSyncCommandDefinition({
      run: (input) => {
        seen.check = input.check;
        return { ok: true, data: data("up-to-date") };
      },
    });
    const brand = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brand.ok) throw new Error("brand");
    const out: string[] = [];
    const sink = { write: (chunk: string) => out.push(chunk) };
    const exitCode = await runCli(
      ["sync", "GH-412", "--check", "--json"],
      { stdout: sink, stderr: sink },
      {
        brand: brand.value,
        clock: { now: () => "2026-11-28T00:00:00Z" },
        newRunId: () => "run-sync-check-cli",
        secrets: [],
        program: { commands: { sync: definition } },
      } as never,
    );
    expect(exitCode).toBe(0);
    expect(seen.check).toBe(true);
  });
});
