/**
 * TC-EVT-060 — `events` is prompt-required (19), composed unconditionally with no
 * runtime input, selectable without the containment throw, and reaches its
 * handler through the real entrypoint.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  PROMPT_REQUIRED_COMMANDS,
  runEntrypoint,
  selectPromptRequiredProgram,
} from "../../packages/cli/src/entrypoint";
import { helpEntryFor } from "../../packages/cli/src/help";
import { createProductionComposer } from "../../packages/cli/src/production";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const tempRoot = (): string => {
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  return mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh290-compose-"));
};

const DELIVERED = [
  "status",
  "brief",
  "queue",
  "lanes",
  "blockers",
  "phase",
  "commit",
  "lint",
  "plan",
  "verify",
  "merge",
  "closeout",
  "spend",
  "retro",
  "dispatch",
  "coordinator",
  "daemon",
  "projects",
  "repos",
] as const;

describe("TC-EVT-060 events production composition", () => {
  test("events is prompt-required exactly once and the delivered families survive", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(32);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "events")).toHaveLength(1);
    for (const name of DELIVERED) expect(PROMPT_REQUIRED_COMMANDS).toContain(name);
    // GH-299 appends metrics after steer, GH-295 appends supervise, GH-346
    // appends install, GH-348 appends loop, and GH-350 appends provider, so the
    // delivered tail keeps its order three positions earlier.
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 13]).toBe("events");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 12]).toBe("board");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 11]).toBe("ceremony");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 10]).toBe("steer");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 9]).toBe("metrics");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 8]).toBe("supervise");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 7]).toBe("products");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 6]).toBe("clones");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 5]).toBe("install");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 4]).toBe("loop");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 3]).toBe("provider");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 2]).toBe("push");
    expect(PROMPT_REQUIRED_COMMANDS[PROMPT_REQUIRED_COMMANDS.length - 1]).toBe("sync");
  });

  test("the production composer supplies the runtime with every optional input absent", () => {
    const root = tempRoot();
    try {
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: { HOME: root, PATH: "/usr/bin" },
        cwd: root,
        homeDirectory: root,
        workingName: SYNTHETIC_BRAND.binaryName,
      })(SYNTHETIC_BRAND);
      const events = program.commands.events;
      expect(events).toBeDefined();
      expect(events?.positionals).toEqual({ max: 2 });
      expect(events?.flags).toBeUndefined();
      const selected = selectPromptRequiredProgram(program);
      expect(Object.keys(selected.commands)).toHaveLength(32);
      expect(selected.commands.events).toBeDefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("runEntrypoint reaches the handler with nothing composed", async () => {
    const root = tempRoot();
    try {
      const stdout = bufferSink();
      const stderr = bufferSink();
      const composer = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: { HOME: root, PATH: "/usr/bin" },
        cwd: root,
        homeDirectory: root,
        workingName: SYNTHETIC_BRAND.binaryName,
      });
      const exitCode = await runEntrypoint(["events", "list", "--json"], {
        streams: { stdout, stderr },
        environment: { HOME: root },
        configuredWorkingName: SYNTHETIC_BRAND.binaryName,
        composeProgram: composer,
        clock: { now: () => 1 },
        newRunId: () => "run-events-compose",
      });
      expect(exitCode).toBe(0);
      const envelope = JSON.parse(stdout.value) as {
        data?: { command?: string; topics?: unknown[] };
      };
      expect(envelope.data?.command).toBe("events list");
      expect(envelope.data?.topics).toHaveLength(6);
      expect(stderr.value).toBe("");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a conditional registration fails selection by name", () => {
    const partial = {
      commands: Object.fromEntries(
        DELIVERED.map((name) => [name, helpEntryFor([name]) === undefined ? undefined : {}]),
      ) as Record<string, unknown>,
    };
    expect(() =>
      selectPromptRequiredProgram({
        commands: Object.fromEntries(
          DELIVERED.map((name) => [name, { handler: () => ({ data: {} }) }]),
        ),
      }),
    ).toThrow(/events/);
    expect(partial.commands.events).toBeUndefined();
  });
});
