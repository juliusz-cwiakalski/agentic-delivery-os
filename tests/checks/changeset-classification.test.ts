/**
 * TC-CHGSET-001..013 — the pure classification core: the five documentation
 * classes, the default-requires rule, deletion and rename semantics, order and
 * duplicate independence, and the mutation probes that try to make the
 * classifier exempt a path it must not exempt.
 *
 * Every case is hermetic: the boundary table is pure data, and the rename case
 * reads a temp fixture repository, never this repository's branch state.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CLASSIFICATION_MODULE,
  CLASSIFICATION_MODULE_PATH,
  type ClassificationModule,
  createReleaseRepo,
  makeClassificationMutant,
  PRECHECK_PATH,
  ROOT,
  tableMismatches,
} from "./changeset-support";

const mod: ClassificationModule = await import(CLASSIFICATION_MODULE);
const BOUNDARY_CASES = mod.BOUNDARY_CASES;

const releaseAffectingRows = BOUNDARY_CASES.filter((row) => row.expected === "release-affecting");
const docRowsOf = (id: string): readonly string[] =>
  BOUNDARY_CASES.filter((row) => row.docClass === id).map((row) => row.path);

describe("TC-CHGSET-001..005 every documentation-only class is exempt", () => {
  test("TC-CHGSET-001 DOC-1 doc/** paths are documentation-only", () => {
    const doc1 = docRowsOf("DOC-1");
    expect(doc1.length).toBeGreaterThan(0);
    for (const path of doc1) {
      const result = mod.classifyChangedPaths([path], []);
      expect(result.classification, path).toBe("documentation-only");
      expect(result.releaseAffecting, path).toEqual([]);
    }
  }, 30_000);

  test("TC-CHGSET-002 DOC-2 top-level prose is documentation-only", () => {
    for (const path of ["README.md", "AGENTS.md", "CLAUDE.md"]) {
      expect(mod.classifyPath(path), path).toBe("documentation-only");
    }
    // LICENSE matches no class and is release-affecting (TC-CHGSET-007).
    expect(mod.classifyPath("LICENSE")).toBe("release-affecting");
  }, 30_000);

  test("TC-CHGSET-003 DOC-3 .ai/memory/** is documentation-only", () => {
    const doc3 = docRowsOf("DOC-3");
    expect(doc3.length).toBeGreaterThan(0);
    for (const path of doc3) expect(mod.classifyPath(path), path).toBe("documentation-only");
    // The DOC-3 class must not swallow `.ai/**`.
    expect(mod.classifyPath(".ai/rules/testing-strategy.md")).toBe("release-affecting");
    expect(mod.classifyPath(".ai/agent/pm-instructions.md")).toBe("release-affecting");
  }, 30_000);

  test("TC-CHGSET-004 DOC-4 .changeset/** is documentation-only and is not itself an added changeset", () => {
    for (const path of [".changeset/x-minor.md", ".changeset/config.json"]) {
      expect(mod.classifyPath(path), path).toBe("documentation-only");
    }
    const result = mod.classifyChangedPaths([".changeset/x-minor.md"], []);
    expect(result.classification).toBe("documentation-only");
    expect(result.changesetsAdded).toBe(0);
  }, 30_000);

  test("TC-CHGSET-005 DOC-5 testkit-only is documentation-only", () => {
    for (const path of docRowsOf("DOC-5")) {
      expect(mod.classifyPath(path), path).toBe("documentation-only");
    }
    // Prefix-segment exact: a `testkit` prefix that is not the directory is not exempt.
    expect(mod.classifyPath("packages/testkit-notes.md")).toBe("release-affecting");
    expect(mod.classifyPath("packages/testkit-adjacent/x.ts")).toBe("release-affecting");
  }, 30_000);
});

describe("TC-CHGSET-006..009 release-affecting areas, unknown paths, deletions, renames", () => {
  test("TC-CHGSET-006 every named release-affecting area requires a changeset", () => {
    const areas = releaseAffectingRows
      .map((row) => row.path)
      .filter((path) => path !== "newarea/thing.txt" && path !== "docx/a.md");
    expect(areas.length).toBeGreaterThan(0);
    const result = mod.classifyChangedPaths(areas, []);
    expect(result.classification).toBe("release-affecting");
    for (const path of areas) {
      expect(result.releaseAffecting, path).toContain(path);
    }
    // The subset is deterministic: sorted, so it is independent of input order.
    expect([...result.releaseAffecting]).toEqual([...result.releaseAffecting].sort());
  }, 30_000);

  test("TC-CHGSET-007 an unknown path is release-affecting", () => {
    const unknown = [
      "newarea/thing.txt",
      "LICENSE",
      "SECURITY.md",
      "CONTRIBUTING.md",
      "packages/testkit-notes.md",
      "docx/a.md",
      ".ai/memoryx/a.md",
      ".changesetx/a.md",
      "toolsx",
    ];
    const result = mod.classifyChangedPaths(unknown, []);
    expect(result.classification).toBe("release-affecting");
    expect(result.releaseAffecting).toHaveLength(unknown.length);
    for (const path of unknown) expect(result.releaseAffecting, path).toContain(path);
  }, 30_000);

  test("TC-CHGSET-008 a deletion contributes one changed path and classifies like any other", () => {
    const repo = createReleaseRepo({
      committed: {
        "doc/guides/removed.md": "removed\n",
        "packages/core/src/removed.ts": "removed\n",
        ".opencode/commands/removed.md": "removed\n",
      },
      deleted: [
        "doc/guides/removed.md",
        "packages/core/src/removed.ts",
        ".opencode/commands/removed.md",
      ],
    });
    try {
      const read = mod.readChangedPaths(repo.root, "main");
      expect(read.kind).toBe("read");
      if (read.kind !== "read") return;
      // One deleted path in, one changed path out: no tombstone pair, no drop.
      expect(read.changedPaths).toHaveLength(3);
      expect(read.changedPaths).toContain("doc/guides/removed.md");
      expect(read.changedPaths).toContain("packages/core/src/removed.ts");
      expect(read.changedPaths).toContain(".opencode/commands/removed.md");

      const docsOnly = mod.classifyChangedPaths(["doc/guides/removed.md"], []);
      expect(docsOnly.classification).toBe("documentation-only");

      const mixed = mod.classifyChangedPaths(
        ["doc/guides/removed.md", "packages/core/src/removed.ts"],
        [],
      );
      expect(mixed.classification).toBe("release-affecting");
      expect(mixed.releaseAffecting).toEqual(["packages/core/src/removed.ts"]);
    } finally {
      repo.cleanup();
    }
  }, 30_000);

  test("TC-CHGSET-009 a rename across the boundary is release-affecting through both endpoints", () => {
    const repo = createReleaseRepo({
      committed: {
        "doc/design.md": "design\n",
        "packages/core/old.ts": "old\n",
        "doc/runbook.md": "runbook\n",
      },
      renames: [
        { from: "doc/design.md", to: "packages/core/design.ts" },
        { from: "packages/core/old.ts", to: "doc/old.md" },
        { from: "doc/runbook.md", to: "scripts/runbook.ts" },
      ],
    });
    try {
      const read = mod.readChangedPaths(repo.root, "main");
      expect(read.kind).toBe("read");
      if (read.kind !== "read") return;
      // Both endpoints of every rename enter the set (rename detection disabled).
      for (const path of [
        "doc/design.md",
        "packages/core/design.ts",
        "packages/core/old.ts",
        "doc/old.md",
        "doc/runbook.md",
        "scripts/runbook.ts",
      ]) {
        expect(read.changedPaths, path).toContain(path);
      }

      const docsToPackages = mod.classifyChangedPaths(
        ["doc/design.md", "packages/core/design.ts"],
        [],
      );
      expect(docsToPackages.classification).toBe("release-affecting");
      expect(docsToPackages.releaseAffecting).toContain("packages/core/design.ts");

      const packagesToDocs = mod.classifyChangedPaths(["packages/core/old.ts", "doc/old.md"], []);
      expect(packagesToDocs.classification).toBe("release-affecting");
      expect(packagesToDocs.releaseAffecting).toContain("packages/core/old.ts");

      const docsToScripts = mod.classifyChangedPaths(["doc/runbook.md", "scripts/runbook.ts"], []);
      expect(docsToScripts.classification).toBe("release-affecting");
      expect(docsToScripts.releaseAffecting).toContain("scripts/runbook.ts");

      // No rename pair is documentation-only.
      expect(mod.classifyChangedPaths(read.changedPaths, []).classification).toBe(
        "release-affecting",
      );
    } finally {
      repo.cleanup();
    }
  }, 30_000);
});

describe("TC-CHGSET-010..012 mutation probes over the classifier", () => {
  test("TC-CHGSET-010 the inverted default is caught", async () => {
    const mutant = makeClassificationMutant([
      {
        search: "? RELEASE_AFFECTING : DOCUMENTATION_ONLY",
        replacement: "? DOCUMENTATION_ONLY : RELEASE_AFFECTING",
      },
    ]);
    try {
      const module = await mutant.importModule();
      const mismatches = tableMismatches(module, BOUNDARY_CASES);
      expect(mismatches.length).toBeGreaterThan(0);
      // The default is inverted: unmatched paths become documentation-only.
      expect(mismatches).toContain("packages/core/src/branding/index.ts");
      expect(mismatches).toContain("newarea/thing.txt");
      // The matched side moves too, which is what a swap (not a double-exempt)
      // mutant proves: the comparison, not only its else-branch, decides.
      expect(mismatches).toContain("doc/spec/features/x.md");
      expect(mismatches).toContain("README.md");
      // Non-vacuity: the live module passes the same table.
      expect(tableMismatches(mod, BOUNDARY_CASES)).toEqual([]);
    } finally {
      mutant.cleanup();
    }
  }, 30_000);

  test("TC-CHGSET-011 the testkit exemption widened to packages/**, and DOC-1 widened to any `doc`, are caught", async () => {
    const widenedTestkit = makeClassificationMutant([
      { search: 'base: "packages/testkit"', replacement: 'base: "packages"' },
    ]);
    try {
      const module = await widenedTestkit.importModule();
      const mismatches = tableMismatches(module, BOUNDARY_CASES);
      for (const path of [
        "packages/core/src/branding/index.ts",
        "packages/adapters/src/io/x.ts",
        "packages/cli/src/index.ts",
        "packages/mcp/src/x.ts",
        "packages/opencode/src/x.ts",
      ]) {
        expect(mismatches, path).toContain(path);
      }
    } finally {
      widenedTestkit.cleanup();
    }

    const widenedDoc = makeClassificationMutant([
      {
        search: `path === base || path.startsWith(\`\${base}/\`)`,
        replacement: "path.includes(base)",
      },
    ]);
    try {
      const module = await widenedDoc.importModule();
      const mismatches = tableMismatches(module, BOUNDARY_CASES);
      expect(mismatches).toContain("docx/a.md");
      expect(mismatches).toContain("newarea/doc.txt");
    } finally {
      widenedDoc.cleanup();
    }

    expect(tableMismatches(mod, BOUNDARY_CASES)).toEqual([]);
  }, 30_000);

  test("TC-CHGSET-012 a removed documentation class is caught, and only that class", async () => {
    const removals: readonly {
      readonly search: string;
      readonly expectedRows: readonly string[];
    }[] = [
      {
        search:
          '  { id: "DOC-2", kind: "exact", paths: ["README.md", "AGENTS.md", "CLAUDE.md"] },\n',
        expectedRows: docRowsOf("DOC-2"),
      },
      {
        search: '  { id: "DOC-3", kind: "prefix", base: ".ai/memory" },\n',
        expectedRows: docRowsOf("DOC-3"),
      },
      {
        search: '  { id: "DOC-4", kind: "prefix", base: ".changeset" },\n',
        expectedRows: docRowsOf("DOC-4"),
      },
    ];
    for (const removal of removals) {
      const mutant = makeClassificationMutant([{ search: removal.search, replacement: "" }]);
      try {
        const module = await mutant.importModule();
        const mismatches = tableMismatches(module, BOUNDARY_CASES);
        expect([...mismatches].sort()).toEqual([...removal.expectedRows].sort());
      } finally {
        mutant.cleanup();
      }
    }
    expect(tableMismatches(mod, BOUNDARY_CASES)).toEqual([]);
  }, 30_000);
});

describe("TC-CHGSET-013 classification is independent of path order and duplicates", () => {
  test("the classification, the sorted subset and the count are equal across four inputs", () => {
    const mixed = [
      "doc/guides/x.md",
      "packages/core/src/x.ts",
      ".opencode/agents/coder.md",
      "scripts/checks/y.ts",
      "README.md",
    ];
    const reverse = [...mixed].reverse();
    const sortedCopy = [...mixed].sort();
    const duplicated = [...mixed, ...mixed, "packages/core/src/x.ts"];
    const results = [mixed, reverse, sortedCopy, duplicated].map((paths) =>
      mod.classifyChangedPaths(paths, []),
    );
    const first = results[0];
    expect(first).toBeDefined();
    if (first === undefined) return;
    for (const result of results) {
      expect(result.classification).toBe(first.classification);
      expect([...result.releaseAffecting]).toEqual([...first.releaseAffecting]);
      expect(result.changesetsAdded).toBe(first.changesetsAdded);
    }
    // Duplicates do not inflate the count the message prints.
    expect(first.releaseAffecting).toHaveLength(3);
  }, 30_000);
});

describe("TC-CHGSET-080 the dependency and import floor", () => {
  test("the core and the entry import only node builtins and relative modules", () => {
    const specifiers: string[] = [];
    for (const relative of [CLASSIFICATION_MODULE_PATH, PRECHECK_PATH]) {
      const source = readFileSync(join(ROOT, relative), "utf8");
      for (const match of source.matchAll(/(?:from|import)\s+"([^"]+)"/g)) {
        specifiers.push(match[1] ?? "");
      }
    }
    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) {
      const allowed =
        specifier.startsWith("node:") || specifier.startsWith("./") || specifier.startsWith("../");
      expect(allowed, specifier).toBe(true);
      expect(specifier).not.toContain("dist/");
      expect(specifier).not.toContain("@delivery-os/");
    }
  }, 30_000);
});
