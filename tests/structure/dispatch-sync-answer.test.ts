/** GH-412 TC-SYNCTAIL-008 — the `sync` answer contract. */
import { describe, expect, test } from "bun:test";
import { createSyncCommandDefinition } from "../../packages/cli/src/commands/sync";
import { renderOpenSyncText } from "../../packages/cli/src/output/sync-text";
import {
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  type SyncCommandData,
} from "../../packages/core/src/contracts/index";
import type {
  LaneSyncResult,
  OpenSyncCommandData,
  OpenSyncEntry,
  OpenSyncResult,
} from "../../packages/core/src/app/dispatch-lane-sync";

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

const openEntry = (
  ref: string,
  syncOutcome: OpenSyncEntry["sync"]["outcome"],
  options: {
    readonly verificationMode?: "reuse" | "run" | "none";
    readonly verificationPassed?: boolean;
    readonly publicationOutcome?: OpenSyncEntry["publication"]["outcome"];
  } = {},
): OpenSyncEntry => ({
  ref,
  laneWorktreePath: `/wt/${ref}`,
  sync:
    syncOutcome === "skipped"
      ? { outcome: "skipped", reason: "no-lane-worktree" }
      : {
          outcome: syncOutcome,
          branch: `feat/${ref}/x`,
          consumed: false,
          recorded: syncOutcome === "synced" || syncOutcome === "up-to-date",
          ...(syncOutcome === "synced" ? { headAfter: "3".repeat(40) } : {}),
        },
  verification: {
    mode: options.verificationMode ?? (syncOutcome === "synced" ? "reuse" : "none"),
    passed: options.verificationPassed ?? true,
  },
  publication: {
    outcome: options.publicationOutcome ?? (syncOutcome === "synced" ? "pushed" : "none"),
    ...(syncOutcome === "synced" ? { head: "3".repeat(40) } : {}),
  },
});

const openData = (entries: readonly OpenSyncEntry[]): OpenSyncCommandData => ({
  entries,
  summary: {
    total: entries.length,
    synced: entries.filter((entry) => entry.sync.outcome === "synced").length,
    upToDate: entries.filter((entry) => entry.sync.outcome === "up-to-date").length,
    skipped: entries.filter((entry) => entry.sync.outcome === "skipped").length,
    conflicted: entries.filter((entry) => entry.sync.outcome === "conflicted").length,
    failed: entries.filter((entry) => entry.sync.outcome === "failed").length,
    budgetExhausted: entries.filter((entry) => entry.sync.outcome === "sync-budget-exhausted")
      .length,
    verified: 0,
    published: 0,
    publicationFailed: 0,
  },
  saturated: false,
  truncated: false,
});

const openResult = (entries: readonly OpenSyncEntry[]): OpenSyncResult => ({
  ok: true,
  data: openData(entries),
});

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
      open: () => openResult([]),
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
      open: () => openResult([]),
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
      open: () => openResult([]),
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
      open: () => openResult([]),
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

describe("GH-541 TC-02 the open-sync answer contract", () => {
  test("`sync --open` calls the open runtime and rejects ref, --check, non-boolean, missing and malformed inputs before any runtime call", async () => {
    let openCalls = 0;
    let runCalls = 0;
    const returned = openResult([openEntry("GH-1", "synced")]);
    const definition = createSyncCommandDefinition({
      run: () => {
        runCalls += 1;
        return { ok: true, data: data("synced") };
      },
      open: () => {
        openCalls += 1;
        return returned;
      },
    });
    const accepted = (await definition.handler(invocation([], { "--open": true }))) as {
      data?: OpenSyncCommandData;
      error?: unknown;
    };
    expect(accepted.error).toBeUndefined();
    expect(accepted.data?.entries[0]?.ref).toBe("GH-1");
    expect(openCalls).toBe(1);
    expect(runCalls).toBe(0);

    const rejectedCases: readonly {
      readonly positionals: readonly string[];
      readonly flags: Record<string, string | true>;
    }[] = [
      { positionals: ["GH-1"], flags: { "--open": true } },
      { positionals: [], flags: { "--open": true, "--check": true } },
      { positionals: [], flags: { "--open": "yes" } },
      { positionals: [], flags: {} },
      { positionals: ["nope"], flags: {} },
    ];
    for (const rejected of rejectedCases) {
      const result = (await definition.handler(
        invocation(rejected.positionals, rejected.flags),
      )) as { error?: { code?: string } };
      expect(result.error?.code).toBe("input.value.rejected");
    }
    expect(openCalls).toBe(1);
    expect(runCalls).toBe(0);
  });

  test("exitProjection returns success for green entries and user-validation for any refusal or failed phase", () => {
    const definition = createSyncCommandDefinition({
      run: () => ({ ok: true, data: data("synced") }),
      open: () => openResult([]),
    });
    const projection = definition.exitProjection as (value: unknown) => string;
    const green = openData([
      openEntry("GH-1", "synced"),
      openEntry("GH-2", "up-to-date"),
      openEntry("GH-3", "skipped"),
    ]);
    expect(projection(green)).toBe("success");
    const badEntries: readonly OpenSyncEntry[] = [
      openEntry("GH-1", "conflicted", { publicationOutcome: "none" }),
      openEntry("GH-2", "failed", { publicationOutcome: "none" }),
      openEntry("GH-3", "sync-budget-exhausted", { publicationOutcome: "none" }),
      openEntry("GH-4", "synced", {
        verificationPassed: false,
        publicationOutcome: "none",
      }),
      openEntry("GH-5", "synced", { publicationOutcome: "failed" }),
      openEntry("GH-6", "up-to-date", { verificationPassed: false }),
      openEntry("GH-7", "synced", { publicationOutcome: "none" }),
    ];
    for (const entry of badEntries) {
      expect(projection(openData([entry]))).toBe("user-validation");
    }
  });

  test("renderOpenSyncText emits one line per entry including publication, bounds output and rejects malformed data", () => {
    const text = renderOpenSyncText(
      openData([openEntry("GH-1", "synced"), openEntry("GH-2", "skipped")]),
    );
    expect(text).toBe(
      "ref=GH-1 sync=synced verification=reuse publication=pushed\n" +
        "ref=GH-2 sync=skipped verification=none publication=none\n",
    );
    expect(renderOpenSyncText(null)).toBeUndefined();
    expect(renderOpenSyncText({ entries: [{ ref: "GH-1" }] })).toBeUndefined();

    const many = openData(
      Array.from({ length: 70 }, (_, index) => openEntry(`GH-${String(index + 1)}`, "synced")),
    );
    const bounded = renderOpenSyncText(many);
    expect(bounded).toBeDefined();
    if (bounded === undefined) return;
    const lines = bounded.trimEnd().split("\n");
    expect(lines).toHaveLength(64);
    expect(Buffer.byteLength(bounded, "utf8")).toBeLessThanOrEqual(8192);

    const oversized = openData(
      Array.from({ length: 64 }, (_, index) =>
        openEntry(`GH-${String(index + 1)}-${"x".repeat(200)}`, "synced"),
      ),
    );
    expect(renderOpenSyncText(oversized)).toBeUndefined();
  });
});
