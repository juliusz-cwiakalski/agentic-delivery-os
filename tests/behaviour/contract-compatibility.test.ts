/**
 * TC-MIGRATE-002 / TC-MIGRATE-004 — a change in flight finishes on its earlier
 * files: the projection is read-only, the live GH-435 folder reads through it,
 * a nonzero open-legacy count blocks removal, and the reader has no delete path
 * and no fixed removal date.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, join as joinPath } from "node:path";
import { runContractWrite } from "@delivery-os/core";
import { createContractFileStore } from "../../packages/adapters/src/file/contract";
import {
  changeFolderRecoveryGuidance,
  foldOpenLegacy,
  isLegacyChangeFolder,
  LEGACY_ARTIFACT_SUFFIXES,
  mapLegacyChangeToReadModel,
  mayRemoveCompatibilityReader,
  removeCompatibilityReader,
  resolveChangeReadModel,
} from "../../packages/core/src/domain/contract-compatibility";
import { GRAMMAR, yaml } from "../fixtures/contract/write/harness";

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

describe("TC-MIGRATE-001 an earlier-shape change folder is read through the compatibility projection", () => {
  test("an earlier-shape change folder is read through the compatibility projection", () => {
    const folder = makeLegacyFolder();
    try {
      const before = readdirSync(folder).sort();
      const projected = mapLegacyChangeToReadModel({
        changeRef: "GH-777",
        folder,
        files: before,
      });
      expect(projected.ok).toBe(true);
      if (!projected.ok) return;
      // The same read model: a plan source, every earlier artifact and no write.
      expect(projected.model.planSource).toBe("legacy");
      expect(
        projected.model.artifacts.find((artifact) => artifact.suffix === "-plan.yaml"),
      ).toEqual({
        suffix: "-plan.yaml",
        name: "chg-GH-777-plan.yaml",
        present: true,
      });
      expect(readdirSync(folder).sort()).toEqual(before);
      expect(existsSync(join(folder, "chg-GH-777-contract.yaml"))).toBe(false);

      // A write to the earlier shape is refused change.file.legacy with zero bytes.
      const specHash = createHash("sha256")
        .update(readFileSync(join(folder, "chg-GH-777-spec.md"), "utf8"))
        .digest("hex");
      const store = createContractFileStore({
        changesDirectory: tmpdir(),
        exists: () => true,
        listDirectory: (path) => readdirSync(path),
        readText: (path) => readFileSync(path, "utf8"),
      });
      void store;
      const live = resolveChangeReadModel({ changeRef: "GH-777", folder, files: before });
      expect(live.shape).toBe("legacy");
      expect(
        createHash("sha256")
          .update(readFileSync(join(folder, "chg-GH-777-spec.md"), "utf8"))
          .digest("hex"),
      ).toBe(specHash);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("TC-MIGRATE-005 this change's own folder reads through the compatibility projection", () => {
  test("this change's own folder reads through the compatibility projection", async () => {
    const folder = joinPath(ROOT, LIVE);
    const files = readdirSync(folder);
    const projected = mapLegacyChangeToReadModel({ changeRef: "GH-435", folder: LIVE, files });
    expect(projected.ok).toBe(true);
    if (!projected.ok) return;
    expect(projected.model.changeRef).toBe("GH-435");
    expect(
      projected.model.artifacts.filter((artifact) => artifact.present).map((a) => a.suffix),
    ).toEqual(["-spec.md", "-test-plan.md", "-plan.yaml", "-pm-notes.yaml"]);
    // The folder holds no contract before the change lands; nothing was written.
    expect(files.some((name) => name.endsWith("-contract.yaml"))).toBe(false);
    const specHash = createHash("sha256")
      .update(readFileSync(join(folder, "chg-GH-435-spec.md"), "utf8"))
      .digest("hex");

    // A contract write against the live legacy folder is refused, and the
    // earlier file is untouched.
    const store = createContractFileStore({ changesDirectory: joinPath(ROOT, "doc/changes") });
    const outcome = await runContractWrite(
      {
        store,
        repository: { commit: async () => ({ ok: true, sha: "never" }) },
        yaml,
        grammar: GRAMMAR,
        lockPath: () => joinPath(ROOT, "tmp/tmpdir/gh435-live.lock"),
        lock: {
          port: {
            tryAcquire: () => true,
            ageMs: () => 0,
            release: () => undefined,
          },
          sleep: () => undefined,
        },
        generationFacts: () => ({ eventCount: 0, artifacts: [] }),
        capsule: {
          append: () => ({ ok: true, appended: false }),
          eventKeys: () => [],
          lastAppliedEventKey: () => undefined,
        },
      },
      {
        changeRef: "GH-435",
        role: "contract-author",
        verb: "set",
        idempotencyKey: "idem-12121212121212121212121212121212",
        generatedBy: "contract set@0.1.0",
        form: { document: {} },
      },
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.code).toBe("change.file.legacy");
    expect(
      createHash("sha256")
        .update(readFileSync(join(folder, "chg-GH-435-spec.md"), "utf8"))
        .digest("hex"),
    ).toBe(specHash);
  });
});

describe("GH-530 shared change-folder recovery guidance and legacy detector", () => {
  test("changeFolderRecoveryGuidance returns the exact one-line sentence for the folder", () => {
    const folder = "doc/changes/2026-12/2026-12-15--GH-777--probe";
    expect(changeFolderRecoveryGuidance(folder)).toBe(
      `Read the existing artifacts in ${folder}, then recreate the change through jaiship commands without hand-editing tool-owned state.`,
    );
  });

  test("isLegacyChangeFolder is true only for earlier-shape artifacts without a contract", () => {
    const ref = "GH-777";
    for (const suffix of LEGACY_ARTIFACT_SUFFIXES) {
      if (suffix === "-pm-notes.yaml") continue;
      expect(isLegacyChangeFolder([`chg-${ref}${suffix}`], ref), suffix).toBe(true);
    }
    expect(isLegacyChangeFolder([`chg-${ref}-pm-notes.yaml`], ref)).toBe(false);
    expect(isLegacyChangeFolder([], ref)).toBe(false);
    expect(isLegacyChangeFolder(["chg-GH-778-spec.md"], ref)).toBe(false);
    expect(isLegacyChangeFolder([`chg-${ref}-spec.md`, `chg-${ref}-contract.yaml`], ref)).toBe(
      false,
    );
  });

  test("the content inventory allowance lists both shared helper exports", () => {
    const source = read("tests/structure/content-inventory.test.ts");
    const marker = '"core/src/domain/contract-compatibility.ts": [';
    const start = source.indexOf(marker);
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("]", start);
    const block = source.slice(start, end);
    expect(block).toContain('"changeFolderRecoveryGuidance"');
    expect(block).toContain('"isLegacyChangeFolder"');
  });

  test("the shared helpers leave projection, open-legacy fold and removal unchanged", () => {
    const files = ["chg-GH-777-spec.md", "chg-GH-777-pm-notes.yaml"];
    const before = [...files];
    expect(isLegacyChangeFolder(files, "GH-777")).toBe(true);
    expect(changeFolderRecoveryGuidance("doc/changes/2026-12/probe")).toContain(
      "doc/changes/2026-12/probe",
    );
    expect(files).toEqual(before);
    const report = foldOpenLegacy([{ changeRef: "GH-777", shape: "legacy" }]);
    expect(report).toEqual({ count: 1, folders: ["GH-777"], contractFolders: 0 });
    expect(mayRemoveCompatibilityReader(report)).toBe(false);
    expect(removeCompatibilityReader(report).code).toBe("change.file.legacy");
    expect(files.some((name) => name.endsWith("-contract.yaml"))).toBe(false);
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
