/**
 * GH-437 F-06 (AC-09, DEC-13) — the obligation family reaches the shipped
 * entrypoint, is the fortieth and last prompt-required name after `review`, and
 * carries its M6 reference page and coverage row.
 *
 * The reachability arm drives the real `runEntrypoint` over a composed program
 * that carries the family and proves the handler answers; the control drops the
 * family and proves the entrypoint fails closed by name instead of shipping a
 * partial surface.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PROMPT_REQUIRED_COMMANDS, runEntrypoint } from "../../packages/cli/src/entrypoint";
import { allHelpEntries, helpEntryFor } from "../../packages/cli/src/help";
import { runHelpGuideCoverage } from "../../scripts/checks/help-guide-coverage";
import type { CommandProgram } from "../../packages/cli/src/index";
import { bufferSink } from "../golden/helpers";

const ROOT = process.cwd();
const PAGE = "doc/planning/oss-tooling/milestones/m6/commands/obligation.md";

const composed = (withObligation: boolean): CommandProgram => {
  const commands: Record<string, unknown> = {};
  for (const name of PROMPT_REQUIRED_COMMANDS) {
    if (name === "obligation" && !withObligation) continue;
    commands[name] =
      name === "obligation"
        ? {
            positionals: { max: 3 },
            handler: () => ({ data: { arm: "obligation-mutate", status: "killed" } }),
          }
        : { handler: () => ({ data: {} }) };
  }
  return { commands } as unknown as CommandProgram;
};

describe("GH-437 the obligation family is mounted and documented", () => {
  test("obligation is the fortieth prompt-required name, before the final message, evidence and doctor families", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(44);
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    expect(PROMPT_REQUIRED_COMMANDS.at(-4)).toBe("message");
    expect(PROMPT_REQUIRED_COMMANDS.at(-5)).toBe("obligation");
    expect(PROMPT_REQUIRED_COMMANDS.at(-6)).toBe("review");
    expect(PROMPT_REQUIRED_COMMANDS.indexOf("obligation")).toBe(39);
    expect(PROMPT_REQUIRED_COMMANDS.filter((name) => name === "obligation")).toHaveLength(1);
  });

  test("the shipped entrypoint resolves the family and refuses a program that drops it", async () => {
    const stdout = bufferSink();
    const stderr = bufferSink();
    const exit = await runEntrypoint(["obligation", "mutate", "GH-999", "--json"], {
      streams: { stdout, stderr },
      environment: {},
      declaredWorkingName: "jaiship",
      composeProgram: async () => composed(true),
      clock: { now: () => 1 },
      newRunId: () => "run-obligation-surface",
    });
    expect(exit).toBe(0);
    expect(stdout.value).toContain('"arm": "obligation-mutate"');

    const missingStdout = bufferSink();
    const missingStderr = bufferSink();
    const missing = await runEntrypoint(["obligation", "--json"], {
      streams: { stdout: missingStdout, stderr: missingStderr },
      environment: {},
      declaredWorkingName: "jaiship",
      composeProgram: async () => composed(false),
      clock: { now: () => 1 },
      newRunId: () => "run-obligation-missing",
    });
    expect(missing).toBe(2);
    expect(missingStdout.value).toContain("fallback.internal");
    expect(missingStdout.value).toContain("is not part of the composed prompt-required set");
  });

  test("the family carries its one static help entry and the M6 reference page", () => {
    const entry = helpEntryFor(["obligation"]);
    expect(entry).toBeDefined();
    expect(entry?.usage).toEqual([
      "<binary> obligation run <ref> --leg base|candidate [--scope acceptance] [--id PROOF-<nn>]",
      "<binary> obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] [--removal] --role reviewer",
    ]);
    expect(entry?.seeAlso).toEqual([PAGE]);
    expect(allHelpEntries().filter((help) => help.path[0] === "obligation")).toHaveLength(1);

    const path = join(ROOT, PAGE);
    expect(existsSync(path)).toBe(true);
    const page = readFileSync(path, "utf8");
    expect(page).toContain("--help");
    expect(page).toContain("--version");
    expect(page).toContain("obligation mutate");
    expect(page).toContain(".jaiship/mutation/");
    expect(page).toContain("host-local");
  });

  test("the coverage inventory names the family and the page and the matrix is green", () => {
    const inventory = JSON.parse(
      readFileSync(join(ROOT, "tests/fixtures/help-guide/coverage.json"), "utf8"),
    ) as { readonly commands: readonly string[]; readonly referencePages: readonly string[] };
    expect(inventory.commands).toContain("obligation");
    expect(inventory.referencePages).toContain(PAGE);
    expect(runHelpGuideCoverage(ROOT)).toEqual([]);
  });
});
