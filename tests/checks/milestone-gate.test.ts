/**
 * TC-GATE-001 — the aggregate gate stays offline and ordered.
 *
 * The check chain keeps its five named steps, the GH-394 allowlist tripwire,
 * the memory member, the three token-scan members, and the three trailing
 * scans, gains no milestone or network step, and no chain-reachable module
 * imports the GitHub adapter. The new suites ride the existing `bun test`
 * discovery only.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  NAMED_CHECKS,
  validate as validateScriptSurface,
} from "../../scripts/checks/script-surface";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const manifest = (): { scripts?: Record<string, string> } =>
  JSON.parse(read("package.json")) as { scripts?: Record<string, string> };

const modules = [
  "scripts/checks/milestone-attachment.ts",
  "scripts/checks/milestone-attachment-runner.ts",
  "scripts/checks/milestone-attachment-github.ts",
] as const;

describe("TC-GATE-001 aggregate chain unchanged and ordered", () => {
  test("the five named checks, the tripwire and memory members, the three scan members, and the three trailing scans stay ordered", () => {
    const check = manifest().scripts?.check ?? "";
    const parts = check.split("&&").map((part) => part.trim());
    // Superseded by an order assertion: the pre-check step sits between typecheck
    // and the test step and is not one of the five named checks, so a positional
    // first-five slice cannot survive.
    const PRECHECK_STEP = "bun run scripts/checks/changeset-precheck.ts";
    expect(parts.filter((part) => part === PRECHECK_STEP)).toHaveLength(1);
    expect(parts.indexOf(PRECHECK_STEP)).toBeLessThan(parts.indexOf("pnpm test"));
    let cursor = -1;
    for (const name of NAMED_CHECKS) {
      const index = parts.findIndex((part, at) => at > cursor && part.includes(name));
      expect(index, name).toBeGreaterThan(cursor);
      cursor = index;
    }
    // Re-pinned (GH-394 review iter-2 F-7; GH-423 plan phase 6): the allowlist
    // tripwire is a deliberate chain member between check:boundaries and
    // check:memory, shifted by one by the inserted pre-check step.
    expect(parts[NAMED_CHECKS.length + 1]).toContain("scripts/checks/allowlist-tripwire.ts");
    const memoryIndex = parts.indexOf("pnpm check:memory");
    expect(memoryIndex).toBe(NAMED_CHECKS.length + 2);
    expect(parts[memoryIndex + 1]).toContain("pnpm check:forbidden-literals");
    // Re-pinned (GH-406 phase 1; GH-408 plan phase 4): the new-code naming
    // rule and the prose vocabulary scan are the token-scan members between
    // check:forbidden-literals and check:namespace-tree.
    expect(parts[memoryIndex + 2]).toContain("scripts/checks/new-code-naming.ts");
    expect(parts[memoryIndex + 3]).toContain("pnpm check:vocabulary-prose");
    expect(parts[memoryIndex + 4]).toContain("pnpm check:namespace-tree");
    // Re-pinned (GH-437 plan phase 3): the surface-map check is the member
    // between the contract-schema examples and the retired-phase callers.
    // Re-pinned (GH-441 plan phase 4): the identifier lint is the member between
    // check:namespace-tree and the prompt-conformance scan. Re-pinned (GH-422
    // plan phase 3): the seat-binding invariant is the member between the
    // identifier lint and the prompt-conformance scan.
    expect(parts[memoryIndex + 5]).toContain("bun run scripts/checks/id-prefix-register.ts");
    expect(parts[memoryIndex + 6]).toContain("bun run scripts/checks/harness-seat-binding.ts");
    for (const scan of [
      "bun run scripts/checks/id-prefix-register.ts",
      "bun run scripts/checks/harness-seat-binding.ts",
      "scripts/checks/prompt-conformance.ts",
      "scripts/checks/v1-frontmatter.ts",
      "scripts/checks/help-guide-coverage.ts",
      "scripts/checks/contract-schema-examples.ts",
      "scripts/checks/retired-phase-callers.ts",
      "scripts/checks/exports-parity.ts",
    ]) {
      expect(parts.some((part) => part.includes(scan))).toBe(true);
    }
    // GH-423 plan phase 6: the extra +1 term is the inserted pre-check step
    // between typecheck and the test step.
    expect(parts.length).toBe(NAMED_CHECKS.length + 1 + 1 + 1 + 5 + 1 + 7);
  });

  test("the count and index pins are load-bearing: a synthetic insertion before check:memory fails them", () => {
    const check = manifest().scripts?.check ?? "";
    const parts = check.split("&&").map((part) => part.trim());
    const memoryIndex = parts.indexOf("pnpm check:memory");
    expect(memoryIndex).toBe(NAMED_CHECKS.length + 2);
    const inserted = [
      ...parts.slice(0, memoryIndex),
      "bun run scripts/checks/synthetic.ts",
      ...parts.slice(memoryIndex),
    ];
    expect(inserted.length).toBe(parts.length + 1);
    expect(inserted.length).toBe(NAMED_CHECKS.length + 1 + 1 + 1 + 5 + 1 + 8);
    expect(inserted.indexOf("pnpm check:memory")).not.toBe(NAMED_CHECKS.length + 2);
  });

  test("the chain contains no milestone token and no network command", () => {
    const check = manifest().scripts?.check ?? "";
    expect(check).not.toMatch(/milestone/i);
    expect(check).not.toMatch(/ticket-milestone|workflow_dispatch/);
    for (const forbidden of ["curl", "wget", "gh ", "http://", "https://", "node:http", "fetch("]) {
      expect(check).not.toContain(forbidden);
    }
  });

  test("no alternate aggregate exists and the script surface validates", () => {
    const scripts = manifest().scripts ?? {};
    for (const alternate of ["verify", "ci", "all", "validate", "precommit"]) {
      expect(alternate in scripts).toBe(false);
    }
    expect(validateScriptSurface(ROOT)).toEqual([]);
  });
});

describe("TC-GATE-001 no network-capable path is chain-reachable", () => {
  test("the core and runner import no network or process API", () => {
    for (const relative of modules.slice(0, 2)) {
      const text = read(relative);
      for (const forbidden of [
        "node:http",
        "node:https",
        "node:child_process",
        "fetch(",
        "octokit",
        "@octokit",
      ]) {
        expect(text, `${relative}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  test("the GitHub adapter is the only network-capable module and is not imported on a gate path", () => {
    expect(read(modules[2])).toMatch(/fetch\(/);
    expect(read(modules[0])).not.toContain("milestone-attachment-github");
    expect(read(modules[1])).not.toContain("milestone-attachment-github");
    for (const name of readdirSync(join(ROOT, "tests/checks"))) {
      if (!name.endsWith(".test.ts") || name === "milestone-gate.test.ts") continue;
      const text = read(`tests/checks/${name}`);
      expect(text, name).not.toContain('from "../../scripts/checks/milestone-attachment-github"');
    }
  });

  test("the new suites ride bun test discovery and no manifest script names them", () => {
    const scripts = manifest().scripts ?? {};
    const serialized = JSON.stringify(scripts);
    expect(serialized).not.toContain("milestone");
    expect(serialized).not.toContain("tests/checks");
    // Re-pinned (GH-424 plan phase 2): the test step runs Bun's own runner over
    // the whole tree through the duration wrapper, with no suite named here.
    expect(scripts.test).toBe("bun run scripts/gate/battery-durations.ts run");
    expect(serialized).not.toContain("ticket-milestone-check.yml");
  });

  test("the workflow path is absent from the aggregate and every manifest script", () => {
    const text = JSON.stringify(manifest());
    expect(text).not.toContain("ticket-milestone-check.yml");
    expect(text).not.toContain("milestone-attachment");
  });
});
