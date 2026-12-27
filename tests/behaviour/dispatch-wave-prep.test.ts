/**
 * GH-497 AC-06 (PROOF-06, TC-06) — the contract-only prep prompt and
 * `dispatch wave`: at most the configured lane cap starts concurrently, the
 * remainder is reported held with reason lane-cap, and a malformed invocation
 * starts no session.
 */
import { describe, expect, test } from "bun:test";
import {
  createDispatchCommandDefinition,
  type DispatchCommandRuntime,
} from "../../packages/cli/src/commands/dispatch";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import type { DispatchRunResult } from "../../packages/core/src/app/dispatch";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  buildPrepWavePrompt,
  prepPromptSectionsPresent,
} from "../../packages/core/src/domain/dispatch-prompt";

const brand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!resolved.ok) throw new Error("brand resolution failed");
  return resolved.value;
})();

const completed = (ref: string): DispatchRunResult =>
  ({
    ok: true,
    data: {
      result: "delivered",
      prUrl: null,
      exitCode: 0,
      lastMessage: "",
      resultToken: "delivered",
    },
    attempt: { attemptId: `attempt-${ref}` },
    projectionClass: "success",
  }) as unknown as DispatchRunResult;

const failed = (ref: string): DispatchRunResult => ({
  ok: false,
  error: { kind: "queue", code: "queue.single-flight", summary: ref },
});

const runtime = (
  cap: number,
  onRun: (ref: string) => DispatchRunResult,
): DispatchCommandRuntime => ({
  run: { run: async () => failed("unused") },
  wave: {
    cap: () => cap,
    runPrep: async (ref) => onRun(ref),
  },
});

const invoke = async (argv: readonly string[], composition: DispatchCommandRuntime) => {
  const out: string[] = [];
  const err: string[] = [];
  const streams: CliStreams = {
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
  };
  const exit = await runCli(argv, streams, {
    brand,
    clock: { now: () => Date.parse("2026-12-12T00:00:00.000Z") },
    newRunId: () => "run-wave",
    secrets: [],
    program: { commands: { dispatch: createDispatchCommandDefinition(composition) } },
  });
  const stdout = out.join("");
  const trimmed = stdout.trim();
  return {
    exit,
    stdout,
    stderr: err.join(""),
    ...(trimmed.startsWith("{") ? { envelope: JSON.parse(trimmed) as unknown } : {}),
  };
};

describe("TC-06 the prep prompt stays contract-only", () => {
  test("every prep section is present and delivery is forbidden", () => {
    const prompt = buildPrepWavePrompt({ ref: "GH-497", baseBranch: "main-tools" });
    expect(prepPromptSectionsPresent(prompt)).toBe(true);
    expect(prompt).toContain("GH-497");
    expect(prompt).toContain("main-tools");
    expect(prompt).toContain("Do not deliver it.");
    expect(prompt).toContain("Do not run a delivery phase");
    expect(prompt).not.toContain("## Delivery lifecycle (eleven phases)");
  });
});

describe("TC-06 dispatch wave respects the cap and reports the held refs", () => {
  test("a wave larger than the cap starts cap runs and holds the remainder", async () => {
    const started: string[] = [];
    const result = await invoke(
      ["dispatch", "wave", "GH-601", "GH-602", "GH-603", "--json"],
      runtime(2, (ref) => {
        started.push(ref);
        return completed(ref);
      }),
    );
    expect(result.exit).toBe(0);
    expect(started).toEqual(["GH-601", "GH-602"]);
    const data = (result.envelope as { data: Record<string, unknown> }).data;
    expect(data.cap).toBe(2);
    expect(data.requested).toBe(3);
    expect(data.mode).toBe("prep");
    expect((data.started as { ref: string }[]).map((lane) => lane.ref)).toEqual([
      "GH-601",
      "GH-602",
    ]);
    expect(data.held).toEqual(["GH-603"]);
    expect(data.holdReason).toBe("lane-cap");
  });

  test("a failed prep run is reported with its classified identity and never blocks the wave", async () => {
    const result = await invoke(
      ["dispatch", "wave", "GH-601", "GH-602"],
      runtime(4, (ref) => (ref === "GH-602" ? failed(ref) : completed(ref))),
    );
    expect(result.exit).toBe(0);
    expect(result.stdout).toContain("completed GH-601");
    expect(result.stdout).toContain("failed GH-602 queue.single-flight");
    expect(result.stdout).toContain("held=0");
  });

  test("a malformed invocation starts no session", async () => {
    const started: string[] = [];
    const composition = runtime(4, (ref) => {
      started.push(ref);
      return completed(ref);
    });
    for (const argv of [
      ["dispatch", "wave"],
      ["dispatch", "wave", "not-a-ref"],
      ["dispatch", "wave", "GH-601", "GH-601"],
      ["dispatch", "wave", "GH-601", "--harness", "opencode"],
    ]) {
      const result = await invoke([...argv, "--json"], composition);
      expect(result.exit, argv.join(" ")).toBe(1);
    }
    expect(started).toEqual([]);
  });

  test("two fresh refs at the cap both complete when admitted with no held remainder", async () => {
    const started: string[] = [];
    const result = await invoke(
      ["dispatch", "wave", "GH-611", "GH-612", "--json"],
      runtime(2, (ref) => {
        started.push(ref);
        return completed(ref);
      }),
    );
    expect(result.exit).toBe(0);
    expect(started).toEqual(["GH-611", "GH-612"]);
    const data = (result.envelope as { data: Record<string, unknown> }).data;
    expect(data.cap).toBe(2);
    expect(data.requested).toBe(2);
    expect(data.mode).toBe("prep");
    expect(data.started).toEqual([
      { ref: "GH-611", outcome: "completed" },
      { ref: "GH-612", outcome: "completed" },
    ]);
    expect(data.held).toEqual([]);
    expect(data.holdReason).toBeUndefined();
  });

  test("one ref receives a typed per-ref conflict refusal while the other eligible ref completes and the remainder stays held lane-cap", async () => {
    const started: string[] = [];
    const conflict = (ref: string): DispatchRunResult => ({
      ok: false,
      error: {
        kind: "queue",
        code: "queue.lease-conflict",
        summary: `${ref} overlap:GH-601; shared:packages/core/src/x.ts`,
      },
    });
    const result = await invoke(
      ["dispatch", "wave", "GH-621", "GH-622", "GH-623", "--json"],
      runtime(2, (ref) => {
        started.push(ref);
        return ref === "GH-621" ? conflict(ref) : completed(ref);
      }),
    );
    expect(result.exit).toBe(0);
    expect(started).toEqual(["GH-621", "GH-622"]);
    const data = (result.envelope as { data: Record<string, unknown> }).data;
    expect(data.cap).toBe(2);
    expect(data.requested).toBe(3);
    expect(data.started).toEqual([
      { ref: "GH-621", outcome: "failed", kind: "queue", code: "queue.lease-conflict" },
      { ref: "GH-622", outcome: "completed" },
    ]);
    expect(data.held).toEqual(["GH-623"]);
    expect(data.holdReason).toBe("lane-cap");
  });
});
