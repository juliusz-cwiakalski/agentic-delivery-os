/**
 * TC-EXIT-002 — every forbidden exit-code form fails by mutation with file, line,
 * and literal; the projection module is the only permitted digit home.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { MCP_LIFECYCLE, SCOPE_LABEL, scanRoot } from "../../scripts/checks/exit-code-literals";

const ROOT = process.cwd();
const PROJECTION = "packages/cli/src/projection.ts";
const tempRoots: string[] = [];

const makeTempRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "exit-literals-"));
  tempRoots.push(root);
  cpSync(join(ROOT, "packages/cli/src"), join(root, "packages/cli/src"), { recursive: true });
  mkdirSync(join(root, "packages/core/src/contracts"), { recursive: true });
  cpSync(join(ROOT, "packages/core/src/contracts"), join(root, "packages/core/src/contracts"), {
    recursive: true,
  });
  return root;
};

const writeFile = (root: string, relative: string, content: string): void => {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

const appendFile = (root: string, relative: string, content: string): void => {
  const path = join(root, relative);
  const existing = existsSync(path) ? readFileSync(path, "utf8") : "";
  writeFile(root, relative, `${existing}${content}`);
};

const messages = (failures: readonly string[]): string => failures.join("\n");

const gitStatus = (): string =>
  execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" });

afterEach(() => {
  for (const root of tempRoots) rmSync(root, { recursive: true, force: true });
  tempRoots.length = 0;
});

describe("TC-EXIT-002 delivered state", () => {
  test("the live tree is clean and the scope is reported", () => {
    const before = gitStatus();
    const report = scanRoot(ROOT);
    expect(report.failures).toEqual([]);
    expect(report.scannedFiles).toBeGreaterThan(0);
    expect(report.scope).toBe(SCOPE_LABEL);
    expect(report.scope).toContain("tests/** excluded");
    expect(gitStatus()).toBe(before);
  }, 30_000);
});

describe("TC-EXIT-002 forbidden forms", () => {
  test("(a) exitCode: 2 in a command module fails naming file, line, and literal", () => {
    const root = makeTempRoot();
    appendFile(
      root,
      "packages/cli/src/commands/probe.ts",
      "\nexport const exitCode: number = 2;\n",
    );
    const report = scanRoot(root);
    const text = messages(report.failures);
    expect(text).toContain("packages/cli/src/commands/probe.ts");
    expect(text).toContain("exitCode literal 2");
  }, 30_000);

  test("(a) an exitCode property assignment in a command module fails", () => {
    const root = makeTempRoot();
    appendFile(
      root,
      "packages/cli/src/commands/probe.ts",
      "\nexport const value = { exitCode: 2 };\n",
    );
    const report = scanRoot(root);
    expect(messages(report.failures)).toContain("exitCode literal 2");
  }, 30_000);

  test("(b) process.exit(1) fails", () => {
    const root = makeTempRoot();
    appendFile(root, "packages/cli/src/commands/probe.ts", "\nprocess.exit(1);\n");
    const report = scanRoot(root);
    expect(messages(report.failures)).toContain("process.exit(...) is forbidden");
  }, 30_000);

  test("(c) numeric 3 in the projection table fails", () => {
    const root = makeTempRoot();
    const projection = readFileSync(join(root, PROJECTION), "utf8").replace(
      '"platform-provider": 2',
      '"platform-provider": 3',
    );
    writeFile(root, PROJECTION, projection);
    const report = scanRoot(root);
    const text = messages(report.failures);
    expect(text).toContain(PROJECTION);
    expect(text).toContain("projection literal 3");
  }, 30_000);

  test("(d) exitCode: derived inside the projection module stays clean", () => {
    const root = makeTempRoot();
    appendFile(root, PROJECTION, "\nexport const metadata = { exitCode: derived };\n");
    const report = scanRoot(root);
    expect(report.failures).toEqual([]);
  }, 30_000);

  test("(e) process.exit(3) in the MCP lifecycle module fails naming the literal", () => {
    const root = makeTempRoot();
    writeFile(root, MCP_LIFECYCLE, "process.exit(3);\n");
    const report = scanRoot(root);
    const text = messages(report.failures);
    expect(text).toContain(MCP_LIFECYCLE);
    expect(text).toContain("outside {0,1,2}");
  }, 30_000);

  test("(f) process.exit(0) in a non-lifecycle MCP module still fails", () => {
    const root = makeTempRoot();
    writeFile(root, "packages/mcp/src/commands/probe.ts", "process.exit(0);\n");
    const report = scanRoot(root);
    expect(messages(report.failures)).toContain("process.exit(...) is forbidden");
  }, 30_000);

  test("(g) a numeric exitCode literal in an MCP module still fails", () => {
    const root = makeTempRoot();
    writeFile(
      root,
      "packages/mcp/src/commands/probe.ts",
      "export const value = { exitCode: 2 };\n",
    );
    const report = scanRoot(root);
    expect(messages(report.failures)).toContain("exitCode literal 2");
  }, 30_000);

  test("(h) the lifecycle module may use only 0, 1, and 2", () => {
    const root = makeTempRoot();
    writeFile(root, MCP_LIFECYCLE, "process.exit(0);\nprocess.exit(1);\nprocess.exit(2);\n");
    expect(scanRoot(root).failures).toEqual([]);
  }, 30_000);

  test("process.exit anywhere else in the surface fails", () => {
    const root = makeTempRoot();
    appendFile(root, PROJECTION, "\nprocess.exit(0);\n");
    const report = scanRoot(root);
    expect(messages(report.failures)).toContain("process.exit(...) is forbidden");
  }, 30_000);
});

describe("TC-DOCTOR-017 doctor source contains no exit literal", () => {
  test("the live scan reports no doctor exit literal", () => {
    const report = scanRoot(ROOT);
    expect(report.failures.filter((failure) => failure.includes("doctor"))).toEqual([]);
    const sources = [
      "packages/cli/src/commands/doctor.ts",
      "packages/core/src/domain/doctor.ts",
      "packages/core/src/contracts/doctor.ts",
    ];
    for (const source of sources) {
      const text = readFileSync(join(ROOT, source), "utf8");
      expect(text).not.toContain("process.exit");
      expect(text).not.toMatch(/return\s+[012]\s*;/);
    }
  }, 30_000);

  test("a call-site override fails the scan (control)", () => {
    const root = mkdtempSync(join(tmpdir(), "doctor-exit-"));
    try {
      mkdirSync(join(root, "packages/cli/src/commands"), { recursive: true });
      writeFileSync(
        join(root, "packages/cli/src/commands/doctor.ts"),
        "export const run = (): void => process.exit(0);\n",
      );
      expect(scanRoot(root).failures.some((failure) => failure.includes("doctor"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

/**
 * TC-COORD-004 (exit-literal half, GH-241): the coordinator command module, the
 * supervision engine, and the text renderer contain no exit literal and no
 * stream write; the projection module stays the only digit home.
 */
describe("TC-COORD-004 the coordinator surface carries no exit literal", () => {
  test("the delivered coordinator modules are scanned and clean", () => {
    for (const file of [
      "packages/cli/src/commands/coordinator.ts",
      "packages/cli/src/commands/coordinator-loop.ts",
      "packages/cli/src/output/coordinator-text.ts",
    ]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text).not.toContain("process.exit");
      expect(text).not.toContain("exitCode:");
    }
    expect(scanRoot(ROOT).failures).toEqual([]);
  }, 30_000);

  test("an exit literal in the coordinator engine fails naming the file", () => {
    const root = makeTempRoot();
    appendFile(
      root,
      "packages/cli/src/commands/coordinator-loop.ts",
      "\nexport const coordinatorExit = { exitCode: 2 };\n",
    );
    const report = scanRoot(root);
    expect(messages(report.failures)).toContain("packages/cli/src/commands/coordinator-loop.ts");
    expect(messages(report.failures)).toContain("exitCode literal 2");
  }, 30_000);
});

describe("GH-394 the credential modules carry no exit literal", () => {
  test("the live scan of the credential strategy surface is clean", () => {
    // The credential strategies are delivered-surface files: they classify
    // and return, never exit. The live scan covers them through the standard
    // surface directories.
    const { scan } = require("../../scripts/checks/secret-read-boundary") as {
      scan: (root: string) => readonly unknown[];
    };
    void scan;
    const report = scanRoot(process.cwd());
    const credentialFailures = report.failures.filter((failure: string) =>
      failure.includes("packages/adapters/src/credentials"),
    );
    expect(credentialFailures).toEqual([]);
  }, 30_000);

  test("an exit literal in a credential strategy module fails naming the file", () => {
    const root = makeTempRoot();
    appendFile(
      root,
      "packages/adapters/src/credentials/command-strategy.ts",
      "\nexport const strategyExit = { exitCode: 2 };\n",
    );
    const report = scanRoot(root);
    expect(
      report.failures.some((failure: string) =>
        failure.includes("packages/adapters/src/credentials/command-strategy.ts"),
      ),
    ).toBe(true);
  }, 30_000);
});
