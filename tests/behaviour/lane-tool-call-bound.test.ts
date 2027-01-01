/**
 * GH-468 TC-03 — the committed lane-containment plugin's per-tool-call bound:
 * construction cases, a real long-call fixture at a 200 ms bound and composed
 * harness-signal forwarding.
 */
import { describe, expect, spyOn, test } from "bun:test";
import { homedir } from "node:os";
import { join } from "node:path";
import laneContainmentPlugin, {
  createLaneContainmentPlugin,
} from "../../.opencode/plugin/lane-containment.ts";

const WORKTREE = join(homedir(), ".jaiship-state", "worktrees", "clone-a", "GH-468");

type ToolExecContext = {
  signal?: AbortSignal;
  sessionID?: string;
};

type ToolExecute = (args: unknown, execCtx: ToolExecContext) => unknown;

type Tool = {
  execute: ToolExecute;
};

type FixtureRegistry = {
  list: () => string[];
  get: (name: string) => Tool | undefined;
  update: (name: string, updater: (tool: Tool) => unknown) => void;
};

type FixtureContext = {
  location: { directory: string };
  permission: { hook: (name: string, handler: (input: Record<string, unknown>) => void) => void };
  tool: { transform: (transformer: (registry: FixtureRegistry) => FixtureRegistry) => void };
};

const setupPlugin = (plugin: { setup(ctx: FixtureContext): void }, tools: Map<string, Tool>) => {
  const updates: string[] = [];
  let transformCalls = 0;
  const registry: FixtureRegistry = {
    list: () => [...tools.keys()],
    get: (name) => tools.get(name),
    update: (name, updater) => {
      const tool = tools.get(name);
      if (tool !== undefined) {
        updates.push(name);
        updater(tool);
      }
    },
  };
  const ctx: FixtureContext = {
    location: { directory: WORKTREE },
    permission: { hook: () => {} },
    tool: {
      transform: (transformer) => {
        transformCalls += 1;
        transformer(registry);
      },
    },
  };
  plugin.setup(ctx);
  return { tools, updates, transformCalls };
};

const toolOf = (tools: Map<string, Tool>, name: string): Tool => {
  const tool = tools.get(name);
  if (tool === undefined) throw new Error(`fixture tool ${name} is missing`);
  return tool;
};

describe("GH-468 tool-call bound construction", () => {
  test("TC-03 the default export carries a 2,700,000 ms bound", async () => {
    const tools = new Map<string, Tool>([["shell", { execute: () => "ok" }]]);
    setupPlugin(laneContainmentPlugin, tools);
    const wrapped = toolOf(tools, "shell");
    const timeoutSpy = spyOn(globalThis, "setTimeout");
    try {
      const result = await wrapped.execute(undefined, { signal: new AbortController().signal });
      expect(result).toBe("ok");
      const delays = timeoutSpy.mock.calls.map((call) => call[1]);
      expect(delays).toContain(2_700_000);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  test("TC-03 bound 0 disables the bound without installing a race", async () => {
    const original: Tool = {
      execute: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve("UNBOUNDED"), 25);
        }),
    };
    const tools = new Map<string, Tool>([["shell", original]]);
    const fixture = setupPlugin(createLaneContainmentPlugin(0), tools);
    expect(fixture.transformCalls).toBe(1);
    expect(fixture.updates).toEqual([]);
    expect(toolOf(fixture.tools, "shell")).toBe(original);
    const result = await original.execute(undefined, { signal: new AbortController().signal });
    expect(result).toBe("UNBOUNDED");
  });

  test("TC-03 rejects a bound that is neither 0 nor a positive integer", () => {
    for (const invalid of [
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(() => createLaneContainmentPlugin(invalid)).toThrow();
    }
    expect(() => Reflect.apply(createLaneContainmentPlugin, undefined, ["200"])).toThrow();
    expect(() => Reflect.apply(createLaneContainmentPlugin, undefined, [undefined])).toThrow();
  });
});

describe("GH-468 tool-call bound execution", () => {
  test("TC-03 cuts a real 200 ms long call and records what became of the underlying work", async () => {
    let underlyingState = "pending";
    let observedSignal: AbortSignal | undefined;
    let observedReason: unknown;
    let underlyingTimer: ReturnType<typeof setTimeout> | undefined;
    const tool: Tool = {
      execute: (_args, execCtx) =>
        new Promise((resolve, reject) => {
          const signal = execCtx.signal;
          observedSignal = signal;
          underlyingState = "running";
          if (signal?.aborted) {
            underlyingState = "aborted-at-entry";
            reject(signal.reason instanceof Error ? signal.reason : new Error("aborted"));
            return;
          }
          underlyingTimer = setTimeout(() => {
            underlyingState = "completed";
            resolve("LATE_RESULT");
          }, 1_500);
          signal?.addEventListener(
            "abort",
            () => {
              underlyingState = "cancelled-on-abort";
              observedReason = signal.reason;
              if (underlyingTimer !== undefined) clearTimeout(underlyingTimer);
              reject(
                signal.reason instanceof Error
                  ? signal.reason
                  : new Error("underlying-call-aborted"),
              );
            },
            { once: true },
          );
        }),
    };
    const tools = new Map<string, Tool>([
      ["shell", tool],
      ["read", { execute: () => "fast" }],
    ]);
    const fixture = setupPlugin(createLaneContainmentPlugin(200), tools);
    expect(fixture.updates).toEqual(["shell", "read"]);
    const wrapped = toolOf(fixture.tools, "shell");
    const harnessController = new AbortController();
    const started = performance.now();
    let caught: unknown;
    try {
      await wrapped.execute({ command: "long" }, { signal: harnessController.signal });
    } catch (error: unknown) {
      caught = error;
    }
    const elapsed = performance.now() - started;
    expect(caught).toBeInstanceOf(Error);
    const message = caught instanceof Error ? caught.message : "";
    expect(message).toBe(
      "LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound",
    );
    expect(elapsed).toBeGreaterThanOrEqual(200);
    expect(elapsed).toBeLessThanOrEqual(700);
    expect(observedSignal).toBeDefined();
    expect(observedSignal?.aborted).toBe(true);
    expect(observedReason).toBeInstanceOf(Error);
    expect(observedReason instanceof Error ? observedReason.message : "").toBe(message);
    expect(underlyingTimer).toBeDefined();
    expect(underlyingState).toBe("cancelled-on-abort");
  });

  test("TC-03 forwards a composed signal so a harness abort reaches the wrapped execute", async () => {
    let receivedSignal: AbortSignal | undefined;
    let underlyingState = "pending";
    let observedReason: unknown;
    const tool: Tool = {
      execute: (_args, execCtx) =>
        new Promise((_resolve, reject) => {
          const signal = execCtx.signal;
          receivedSignal = signal;
          underlyingState = "running";
          if (signal?.aborted) {
            underlyingState = "already-aborted";
            reject(signal.reason instanceof Error ? signal.reason : new Error("aborted"));
            return;
          }
          signal?.addEventListener(
            "abort",
            () => {
              underlyingState = "aborted-by-harness";
              observedReason = signal.reason;
              reject(signal.reason instanceof Error ? signal.reason : new Error("aborted"));
            },
            { once: true },
          );
        }),
    };
    const tools = new Map<string, Tool>([["shell", tool]]);
    setupPlugin(createLaneContainmentPlugin(5_000), tools);
    const wrapped = toolOf(tools, "shell");
    const harnessController = new AbortController();
    const abortReason = new Error("harness-or-user-abort");
    const call = wrapped.execute({ command: "wait" }, { signal: harnessController.signal });
    await Promise.resolve();
    harnessController.abort(abortReason);
    let caught: unknown;
    try {
      await call;
    } catch (error: unknown) {
      caught = error;
    }
    expect(receivedSignal).toBeDefined();
    expect(receivedSignal).not.toBe(harnessController.signal);
    expect(receivedSignal?.aborted).toBe(true);
    expect(underlyingState).toBe("aborted-by-harness");
    expect(observedReason).toBe(abortReason);
    expect(caught).toBe(abortReason);
  });

  test("TC-03 an under-bound call returns its result", async () => {
    let observedSignal: AbortSignal | undefined;
    const tool: Tool = {
      execute: (_args, execCtx) => {
        observedSignal = execCtx.signal;
        return new Promise((resolve) => {
          setTimeout(() => resolve("UNDER_BOUND_OK"), 20);
        });
      },
    };
    const tools = new Map<string, Tool>([["shell", tool]]);
    setupPlugin(createLaneContainmentPlugin(200), tools);
    const wrapped = toolOf(tools, "shell");
    const harnessController = new AbortController();
    const started = performance.now();
    const result = await wrapped.execute(undefined, { signal: harnessController.signal });
    const elapsed = performance.now() - started;
    expect(result).toBe("UNDER_BOUND_OK");
    expect(elapsed).toBeLessThan(200);
    expect(harnessController.signal.aborted).toBe(false);
    expect(observedSignal).toBeDefined();
    expect(observedSignal?.aborted).toBe(false);
  });
});
