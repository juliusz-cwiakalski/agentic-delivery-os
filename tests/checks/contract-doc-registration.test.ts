/**
 * TC-DOCS-002 — a current-truth page is registered in the commit that carries
 * it; an M6 reference page is registered by a tree invariant (GH-435 F-12,
 * AC-F12-2, NFR-16).
 *
 * The current-truth half reads the delivered data only: the page set this
 * change adds under `doc/spec/**` is registered exactly once in
 * `scripts/checks/forbidden-literals.registry.json` and carries exactly one
 * `doc/00-index.md` row whose link resolves and whose text names the feature.
 * The M6 half holds for every phase that adds a reference page: the page is
 * registered and named in the help-coverage inventory, and takes an index row
 * only when it is current truth. Four mutant controls prove each half non-vacuous.
 * No case writes a page body: the registration is the registry entry and the
 * index row.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const REGISTRY = "scripts/checks/forbidden-literals.registry.json";
const INDEX = "doc/00-index.md";
const COVERAGE = "tests/fixtures/help-guide/coverage.json";

/** The three current-truth pages this change adds, with the name their row carries. */
const NEW_CURRENT_TRUTH_PAGES = [
  { page: "doc/spec/features/feature-contract.md", name: "Change Contract" },
  { page: "doc/spec/features/feature-preflight.md", name: "Preflight" },
  { page: "doc/spec/features/feature-command-policy.md", name: "Command Policy" },
] as const;

/** The M6 command reference pages the contract and preflight families ship. */
const M6_REFERENCE_PAGES = [
  "doc/planning/oss-tooling/milestones/m6/commands/contract.md",
  "doc/planning/oss-tooling/milestones/m6/commands/preflight.md",
] as const;

const M6_FAMILIES = ["contract", "preflight"] as const;

type PageRow = { readonly page: string; readonly name: string };
type Registry = { readonly registered: readonly string[] };
type Coverage = {
  readonly referencePages: readonly string[];
  readonly commands: readonly string[];
};

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const registryOf = (): Registry => JSON.parse(read(REGISTRY)) as Registry;

const coverageOf = (): Coverage => JSON.parse(read(COVERAGE)) as Coverage;

/** The index rows are the table lines whose first cell is a document link. */
const indexRows = (text: string): readonly string[] =>
  text.split("\n").filter((line) => line.trimStart().startsWith("| ["));

const linkOf = (page: string): string => page.replace(/^doc\//u, "");

/** The current-truth half: one registry entry and one resolving, named index row. */
const registrationViolations = (
  pages: readonly PageRow[],
  registry: readonly string[],
  indexText: string,
  pageText: (page: string) => string | undefined,
): readonly string[] => {
  const failures: string[] = [];
  const rows = indexRows(indexText);
  for (const { page, name } of pages) {
    const entries = registry.filter((entry) => entry === page);
    if (entries.length === 0) failures.push(`missing registry entry for ${page}`);
    if (entries.length > 1) failures.push(`duplicate registry entry for ${page}`);
    const link = linkOf(page);
    const matching = rows.filter((row) => row.includes(`](${link})`));
    if (matching.length === 0) failures.push(`missing index row for ${page}`);
    if (matching.length > 1) failures.push(`duplicate index row for ${page}`);
    const row = matching[0];
    if (row === undefined) continue;
    if (!row.includes(name)) failures.push(`index row does not name the feature for ${page}`);
    const target = /\]\(([^)]+)\)/u.exec(row)?.[1];
    if (target === undefined || pageText(`doc/${target}`) === undefined) {
      failures.push(`index row link does not resolve for ${page}`);
    }
  }
  return failures;
};

/** The M6 half: one registry entry and one help-coverage row, and no index row. */
const referencePageViolations = (
  pages: readonly string[],
  registry: readonly string[],
  coverage: Coverage,
  indexText: string,
): readonly string[] => {
  const failures: string[] = [];
  for (const page of pages) {
    if (registry.filter((entry) => entry === page).length !== 1) {
      failures.push(`missing or duplicate registry entry for ${page}`);
    }
    if (coverage.referencePages.filter((entry) => entry === page).length !== 1) {
      failures.push(`missing or duplicate help-coverage row for ${page}`);
    }
    if (indexRows(indexText).some((row) => row.includes(`](${linkOf(page)})`))) {
      failures.push(`index row for a page that is not current truth: ${page}`);
    }
  }
  return failures;
};

const pageText = (page: string): string | undefined => {
  try {
    return read(page);
  } catch {
    return undefined;
  }
};

describe("TC-DOCS-002 a current-truth page is registered in the commit that carries it", () => {
  test("a current-truth page is registered in the phase-13 commit; an M6 reference page is registered by a tree invariant", () => {
    const registry = registryOf().registered;
    const indexText = read(INDEX);

    // 1. Every new current-truth page is registered once and indexed once, the
    //    link resolves and the row names the feature.
    expect(registrationViolations(NEW_CURRENT_TRUTH_PAGES, registry, indexText, pageText)).toEqual(
      [],
    );

    // 2. `doc/00-index.md` is corpus baseline: it gains rows and no registry entry.
    expect(registry).not.toContain(INDEX);
    expect(existsSync(join(ROOT, INDEX))).toBe(true);

    // 3. The M6 reference pages are registered and inventoried, and they take no
    //    index row because they are not current truth.
    expect(referencePageViolations(M6_REFERENCE_PAGES, registry, coverageOf(), indexText)).toEqual(
      [],
    );
    const coverage = coverageOf();
    for (const family of M6_FAMILIES) expect(coverage.commands).toContain(family);

    // 4. The registration writes no page body: every registered page carries its
    //    own frontmatter identity and heading, and each row is one table line.
    for (const { page, name } of NEW_CURRENT_TRUTH_PAGES) {
      const text = read(page);
      expect(text.startsWith("---\n"), page).toBe(true);
      expect(/^id: SPEC-[A-Z-]+$/mu.test(text), page).toBe(true);
      expect(text.includes(`# Feature Specification: ${name}`), page).toBe(true);
      const row = indexRows(indexText).find((line) => line.includes(`](${linkOf(page)})`));
      expect(row?.split("|").length, page).toBe(4);
    }
  });

  test("four mutant controls fail by name and the delivered data passes", () => {
    const registry = registryOf().registered;
    const indexText = read(INDEX);
    const [first] = NEW_CURRENT_TRUTH_PAGES;
    if (first === undefined) throw new Error("the page set is empty");
    const row = indexRows(indexText).find((line) => line.includes(`](${linkOf(first.page)})`));
    if (row === undefined) throw new Error(`no index row for ${first.page}`);

    // A missing registry entry fails.
    const withoutEntry = registry.filter((entry) => entry !== first.page);
    expect(registrationViolations([first], withoutEntry, indexText, pageText).join("\n")).toContain(
      "missing registry entry",
    );

    // A missing index row fails.
    const withoutRow = indexText
      .split("\n")
      .filter((line) => line !== row)
      .join("\n");
    expect(registrationViolations([first], registry, withoutRow, pageText).join("\n")).toContain(
      "missing index row",
    );

    // A duplicate index row fails.
    const duplicated = `${indexText}\n${row}`;
    expect(registrationViolations([first], registry, duplicated, pageText).join("\n")).toContain(
      "duplicate index row",
    );

    // An unresolved link fails.
    const unresolved = (candidate: string): string | undefined =>
      candidate === `doc/${linkOf(first.page)}` ? undefined : pageText(candidate);
    expect(registrationViolations([first], registry, indexText, unresolved).join("\n")).toContain(
      "index row link does not resolve",
    );

    // The M6 half fails when a help-coverage row is dropped.
    const coverage = coverageOf();
    const [m6] = M6_REFERENCE_PAGES;
    if (m6 === undefined) throw new Error("the M6 page set is empty");
    const withoutCoverageRow: Coverage = {
      ...coverage,
      referencePages: coverage.referencePages.filter((entry) => entry !== m6),
    };
    expect(
      referencePageViolations(M6_REFERENCE_PAGES, registry, withoutCoverageRow, indexText).join(
        "\n",
      ),
    ).toContain("missing or duplicate help-coverage row");
  });
});
