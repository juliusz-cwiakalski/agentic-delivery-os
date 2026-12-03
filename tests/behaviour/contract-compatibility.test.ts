/**
 * TC-MIGRATE-002 / TC-MIGRATE-004 — a change in flight finishes on its earlier
 * files: the projection is read-only, the live GH-435 folder reads through it,
 * a nonzero open-legacy count blocks removal, and the reader has no delete path
 * and no fixed removal date.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LEGACY_ARTIFACT_SUFFIXES,
  foldOpenLegacy,
  mayRemoveCompatibilityReader,
  mapLegacyChangeToReadModel,
  removeCompatibilityReader,
} from "../../packages/core/src/domain/contract-compatibility";

const ROOT = process.cwd();
const LIVE = "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const makeLegacyFolder = (): string => {
  const folder = mkdtempSync(join(tmpdir(), "gh435-legacy-"));
  for (const suffix of LEGACY_ARTIFACT_SUFFIXES) {
    writeFileSync(join(folder, `chg-GH-777${suffix}`), `artifact ${suffix}\n`);
  }
  return folder;
};

describe("TC-MIGRATE-002 a change in flight finishes on its earlier files", () => {
  test("the projection reads every earlier artifact and writes nothing", () => {
    const folder = makeLegacyFolder();
    try {
      const before = readdirSync(folder).sort();
      const bytes = before.map((name) => readFileSync(join(folder, name), "utf8"));
      const projected = mapLegacyChangeToReadModel({
        changeRef: "GH-777",
        folder,
        files: before,
      });
      expect(projected.ok).toBe(true);
      if (!projected.ok) return;
      expect(projected.model.shape).toBe("legacy");
      expect(projected.model.planSource).toBe("legacy");
      expect(projected.model.artifacts.filter((artifact) => artifact.present)).toHaveLength(
        LEGACY_ARTIFACT_SUFFIXES.length,
      );
      // Read-only: the same names and the same bytes remain.
      const after = readdirSync(folder).sort();
      expect(after).toEqual(before);
      expect(after.map((name) => readFileSync(join(folder, name), "utf8"))).toEqual(bytes);
      expect(existsSync(join(folder, "chg-GH-777-contract.yaml"))).toBe(false);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  test("this change's own earlier-shape folder reads through the same projection", () => {
    const files = readdirSync(join(ROOT, LIVE));
    const projected = mapLegacyChangeToReadModel({ changeRef: "GH-435", folder: LIVE, files });
    expect(projected.ok).toBe(true);
    if (!projected.ok) return;
    for (const suffix of ["-spec.md", "-test-plan.md", "-plan.yaml", "-pm-notes.yaml"] as const) {
      expect(
        projected.model.artifacts.find((artifact) => artifact.suffix === suffix)?.present,
        suffix,
      ).toBe(true);
    }
  });

  test("a folder carrying another change's file is refused", () => {
    const projected = mapLegacyChangeToReadModel({
      changeRef: "GH-777",
      folder: "somewhere",
      files: ["chg-GH-778-spec.md"],
    });
    expect(projected.ok).toBe(false);
  });
});

describe("TC-MIGRATE-004 the reader is removed only on a zero open-legacy report", () => {
  test("a nonzero count blocks removal and the report names the folders", () => {
    const report = foldOpenLegacy([
      { changeRef: "GH-435", shape: "legacy" },
      { changeRef: "GH-500", shape: "contract" },
      { changeRef: "GH-501", shape: "legacy" },
    ]);
    expect(report.count).toBe(2);
    expect(report.folders).toEqual(["GH-435", "GH-501"]);
    expect(report.contractFolders).toBe(1);
    expect(mayRemoveCompatibilityReader(report)).toBe(false);
    expect(removeCompatibilityReader(report).code).toBe("change.file.legacy");
  });

  test("a zero report allows removal, and removal is still a later change", () => {
    const report = foldOpenLegacy([{ changeRef: "GH-500", shape: "contract" }]);
    expect(report.count).toBe(0);
    expect(mayRemoveCompatibilityReader(report)).toBe(true);
    const removal = removeCompatibilityReader(report);
    expect(removal.ok).toBe(false);
    expect(removal.detail).toContain("later change");
  });

  test("a structural scan finds no delete path and no fixed date in the reader", () => {
    for (const file of [
      "packages/core/src/domain/contract-compatibility.ts",
      "packages/adapters/src/file/contract-legacy.ts",
    ]) {
      const text = read(file);
      for (const forbidden of [
        "rmSync",
        "unlinkSync",
        "rmdirSync",
        "scheduledRemoval",
        "removalDate",
        "Date.now",
        "new Date(",
      ]) {
        expect(text, `${file}: ${forbidden}`).not.toContain(forbidden);
      }
      expect(text).not.toMatch(/\b20[0-9]{2}-[0-9]{2}-[0-9]{2}\b/u);
    }
  });
});
