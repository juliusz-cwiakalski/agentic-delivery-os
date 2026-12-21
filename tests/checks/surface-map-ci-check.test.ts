/**
 * TC-06 — the aggregate surface-map check (GH-437 AC-06; PROOF-06, DEC-02,
 * DEC-06).
 *
 * The check reads its map from the merge base, reads the change's contract
 * flags, and reports `change.map.protected` for a mapped surface the contract
 * does not flag, naming the path and the flag. It is a named member of the
 * aggregate chain the delivered `ts-aggregate` job runs, and no workflow line
 * changes.
 */

import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSurfaceMapCheck } from "../../scripts/checks/surface-map";

const ROOT = process.cwd();

const CONFIG = `surfaceMap:
  flags:
    contract:
      - packages/core/src/contracts/**
    security:
      - packages/core/src/state/**
  protected:
    - packages/core/src/app/**
thinCoverageBelow: 0.6
`;

const contractOf = (active: readonly string[]): string =>
  [
    "schemaVersion: change.contract.v1",
    "changeRef: GH-437",
    "revision: 1",
    "flags:",
    `  active: [${active.join(", ")}]`,
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

const fixtureRoot = (active: readonly string[]): string => {
  const root = mkdtempSync(join(ROOT, "tmp/tmpdir/surface-map-ci-"));
  const folder = join(root, "doc/changes/2026-12/2026-12-08--GH-437--probe");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "chg-GH-437-contract.yaml"), contractOf(active));
  return root;
};

const readBlobOf = (text: string | undefined) => (): string | undefined => text;

const manifest = (): { scripts?: Record<string, string> } =>
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };

describe("TC-06 a mapped surface the contract does not flag is reported", () => {
  test("an unflagged mapped path is reported naming the path and the flag", () => {
    const root = fixtureRoot(["contract"]);
    try {
      const result = runSurfaceMapCheck({
        root,
        ref: "GH-437",
        baseRef: "base-sha",
        readBlob: readBlobOf(CONFIG),
        changedPaths: ["packages/core/src/state/driver/ledger.ts", "packages/core/src/app/x.ts"],
      });
      expect(result.mapStatus).toBe("read");
      expect(result.findings).toEqual([
        {
          code: "change.map.protected",
          field: "packages/core/src/app/x.ts",
          detail: expect.stringContaining("protected-path"),
        },
        {
          code: "change.map.protected",
          field: "packages/core/src/state/driver/ledger.ts",
          detail: expect.stringContaining("security"),
        },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a mapped path whose flag the contract carries is not reported", () => {
    const root = fixtureRoot(["contract", "security", "protected-path"]);
    try {
      const result = runSurfaceMapCheck({
        root,
        ref: "GH-437",
        baseRef: "base-sha",
        readBlob: readBlobOf(CONFIG),
        changedPaths: ["packages/core/src/state/driver/ledger.ts"],
      });
      expect(result.findings).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a map that declares no surfaceMap branch is reported absent, never failed", () => {
    const root = fixtureRoot(["contract"]);
    try {
      const result = runSurfaceMapCheck({
        root,
        ref: "GH-437",
        baseRef: "base-sha",
        readBlob: readBlobOf("commandPolicy:\n  allow: []\n"),
        changedPaths: ["packages/core/src/state/driver/ledger.ts"],
      });
      expect(result.mapStatus).toBe("absent");
      expect(result.findings).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("an unresolvable read is reported unreadable, never empty", () => {
    const root = fixtureRoot(["contract"]);
    try {
      const result = runSurfaceMapCheck({
        root,
        ref: "GH-437",
        baseRef: "base-sha",
        readBlob: readBlobOf(undefined),
        changedPaths: ["packages/core/src/state/driver/ledger.ts"],
      });
      expect(result.mapStatus).toBe("unreadable");
      expect(result.findings).toEqual([]);
      expect(result.detail ?? "").toContain("unreadable");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-06 the check is an aggregate-chain member and changes no workflow line", () => {
  test("the aggregate chain names the check exactly once", () => {
    const chain = manifest().scripts?.check ?? "";
    const member = "bun run scripts/checks/surface-map.ts";
    expect(chain.split(" && ").filter((step) => step === member)).toHaveLength(1);
    expect(chain).toContain(member);
  }, 30_000);

  test("no workflow line names the check", () => {
    const workflow = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    expect(workflow).not.toContain("surface-map");
  }, 30_000);

  test("the check runs green on the delivered tree through its entrypoint", () => {
    const result = spawnSync(
      process.execPath,
      ["run", join(ROOT, "scripts/checks/surface-map.ts")],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    expect(`${result.stdout ?? ""}${result.stderr ?? ""}`).not.toContain("change.map.protected");
  }, 30_000);
});
