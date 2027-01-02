/**
 * TC-HARN-014 / TC-HARN-005 — spawn-path secret boundary and adapter
 * normalization-only scans.
 *
 * The scan asserts a non-zero file floor. `node:child_process` is confined to
 * the exact declared allowlist below: the adapter git/file/session transports,
 * the provider CLI/MCP transports, the core state driver edge, the dev-only
 * testkit commit harness, and the host runner. Any addition or removal fails by
 * name.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { ambientReadViolations, listTypeScriptFiles } from "../fixtures/harness/neutrality-scans";

const ROOT = process.cwd();
const HARNESS_DIR = "packages/adapters/src/harness";

/**
 * Every file permitted to import `node:child_process` (F-5).
 *
 * The set is exact and declared: each entry is a reviewed spawn site, and an
 * added site and a removed site both fail the equality assertion by name. The
 * inventory is never a prefix, wildcard, or derived scan — a new site is
 * registered here by hand. Each provider CLI transport is its own declared row.
 */
const DECLARED_CHILD_PROCESS_SITES = [
  "packages/adapters/src/credentials/command-strategy.ts",
  "packages/adapters/src/daemon/process.ts",
  "packages/adapters/src/daemon/supervisor.ts",
  "packages/adapters/src/file/commitlint.ts",
  "packages/adapters/src/git/commit.ts",
  "packages/adapters/src/git/index.ts",
  // GH-442: the landed-diff read port is one bounded name-status child site.
  "packages/adapters/src/git/landed-diff.ts",
  "packages/adapters/src/git/merge.ts",
  "packages/adapters/src/git/push.ts",
  "packages/adapters/src/git/product-tree.ts",
  // GH-412: the fetch seam is the typed stack's first remote-read act.
  "packages/adapters/src/git/fetch.ts",
  "packages/adapters/src/git/watchdog.ts",
  "packages/adapters/src/github/cli-transport.ts",
  // The GitLab provider's bounded `glab` child site, beside its GitHub peer.
  "packages/adapters/src/gitlab/cli-transport.ts",
  // GH-336: the Jira provider's bounded MCP stdio child site.
  "packages/adapters/src/jira/mcp-transport.ts",
  "packages/adapters/src/host/index.ts",
  // GH-438: the obligation evidence runner and mutation policy runner spawn
  // under the delivered command policy in their isolated trees.
  "packages/adapters/src/host/mutation-runner.ts",
  "packages/adapters/src/host/obligation-runner.ts",
  "packages/adapters/src/session/commit-one-shot.ts",
  "packages/adapters/src/session/index.ts",
  // GH-489: the synchronous local client bridge to the resident state service.
  "packages/adapters/src/service/transport.ts",
  "packages/core/src/state/driver/runtime-edge.ts",
  "packages/testkit/src/commit/git-repo.ts",
] as const;

const importsOf = (file: string): string[] => {
  const source = ts.createSourceFile(
    file,
    readFileSync(join(ROOT, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
};

describe("TC-HARN-014 spawn-path secret boundary", () => {
  test("the harness adapter tree performs no ambient environment read", () => {
    const files = listTypeScriptFiles(HARNESS_DIR);
    expect(files.length).toBeGreaterThan(0);
    expect(ambientReadViolations(files)).toEqual([]);
  });

  test("node:child_process is confined to the exact declared allowlist", () => {
    // The production `runtime-apis-confinement` rule and the boundaries suite
    // (case `runtime-child-process-adapter-registry` in
    // tests/boundaries/fixtures/cases.ts) prove a non-allowed adapters path
    // importing node:child_process fails the boundary check; this row pins the
    // delivered site set so an addition and a removal both fail by name.
    const packageFiles = listTypeScriptFiles("packages");
    expect(packageFiles.length).toBeGreaterThan(0);
    const observed = packageFiles
      .filter((file) => importsOf(file).includes("node:child_process"))
      .sort();
    expect(observed).toEqual([...DECLARED_CHILD_PROCESS_SITES].sort());
    expect(observed.filter((file) => file.startsWith(HARNESS_DIR))).toEqual([]);
  });

  test("the parent environment enters the builder only as an argument", () => {
    const file = "packages/core/src/domain/harness-spawn-env.ts";
    const text = readFileSync(join(ROOT, file), "utf8");
    expect(text).toContain("parentEnvironment");
    expect(text).not.toContain("process");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const identifiers: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node)) identifiers.push(node.text);
      ts.forEachChild(node, visit);
    };
    visit(source);
    expect(identifiers).toContain("parentEnvironment");
  });

  test("adapters import neither the classifier nor a harness store module", () => {
    const extractionFiles = new Set([
      `${HARNESS_DIR}/sqlite-loader.ts`,
      `${HARNESS_DIR}/telemetry-claude.ts`,
      `${HARNESS_DIR}/telemetry-opencode.ts`,
    ]);
    const files = listTypeScriptFiles(HARNESS_DIR);
    for (const file of files) {
      for (const specifier of importsOf(file)) {
        expect(specifier).not.toContain("harness-classify");
        expect(specifier).not.toContain("core/src/domain");
        expect(specifier).not.toContain("node:child_process");
        if (!extractionFiles.has(file)) {
          expect(specifier.startsWith("node:")).toBe(false);
          expect(specifier.startsWith("bun:")).toBe(false);
        } else {
          const allowed =
            specifier.startsWith("./") ||
            ["node:fs", "node:path", "node:module", "@delivery-os/core/contracts"].includes(
              specifier,
            );
          expect(allowed, `${file}: ${specifier}`).toBe(true);
        }
      }
    }
  });

  test("the opencode adapter carries no timer, ambient read, or child-process import", () => {
    const file = `${HARNESS_DIR}/opencode.ts`;
    const text = readFileSync(join(ROOT, file), "utf8");
    expect(text.length).toBeGreaterThan(0);
    for (const token of [
      "setTimeout",
      "setInterval",
      "setImmediate",
      "queueMicrotask",
      "Date.now",
      "performance.now",
      "process.",
      "globalThis.",
      "node:child_process",
      "Bun.",
    ]) {
      expect(text, token).not.toContain(token);
    }
  });

  test("the host subpath owns both the one-shot runner and the streaming starter", () => {
    const host = readFileSync(join(ROOT, "packages/adapters/src/host/index.ts"), "utf8");
    expect(host).toContain("export const createHostSpawnRunner");
    expect(host).toContain("export const createHostSpawnStarter");
    for (const file of listTypeScriptFiles(HARNESS_DIR)) {
      expect(readFileSync(join(ROOT, file), "utf8"), file).not.toContain("child_process");
    }
  });
});
