/**
 * GH-408 TC-PROSCAN-001/002 and the TC-PROSE-004 matcher cases — the prose
 * vocabulary scan's own tests.
 *
 * The scan passes on the live governed set with the committed registry and
 * shrink-only baseline; the mutation cases prove the matcher (case-insensitive
 * whole word, hyphen/space boundaries, camel compounds, the plural alias,
 * quoted historical titles, the external vendor noun, the shell comment and
 * heredoc rule, the `GOOGLE_PROJECT_ID` machine token, and the CLAUDE.md
 * symlink dedup), the reason requirement, shrink-only enforcement, and the
 * stale-entry failure. Planted violations live in a temp mirror under the
 * session temp root and are never written into the committed tree.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASELINE_PATH,
  type BaselineEntry,
  GOVERNED_MARKDOWN_ROOTS,
  listGovernedFiles,
  maskShell,
  type ProseSource,
  REGISTRY_PATH,
  type ScanRootOptions,
  scanProse,
  scanRoot,
  type VocabularyBaseline,
  type VocabularyRegistry,
} from "../../scripts/checks/vocabulary-prose";

const ROOT = process.cwd();

const EMPTY_REGISTRY: VocabularyRegistry = {
  schemaVersion: "vocabulary-prose.registry.v1",
  tokens: [],
};
const EMPTY_BASELINE: VocabularyBaseline = {
  schemaVersion: "vocabulary-prose.baseline.v1",
  entries: [],
};

const source = (
  path: string,
  text: string,
  kind: ProseSource["kind"] = "markdown",
): ProseSource => ({ path, text, kind });

const baselineOf = (entries: BaselineEntry[]): VocabularyBaseline => ({
  ...EMPTY_BASELINE,
  entries,
});

const scan = (
  text: string,
  options: { kind?: ProseSource["kind"]; entries?: BaselineEntry[] } = {},
) =>
  scanProse({
    sources: [source("doc/guides/example.md", text, options.kind ?? "markdown")],
    registry: EMPTY_REGISTRY,
    baseline: baselineOf(options.entries ?? []),
  });

const tempRoots: string[] = [];
afterEach(() => {
  for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const makeTempRoot = (): string => {
  const base = join(ROOT, "tmp", "tmpdir");
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, "vocab-"));
  tempRoots.push(root);
  return root;
};

describe("TC-PROSCAN-001 the scan holds over the governed set", () => {
  test("the live governed set passes with the committed registry and baseline", () => {
    const outcome = scanRoot(ROOT);
    expect(outcome.failures).toEqual([]);
    expect(outcome.occurrences).toEqual([]);
    expect(outcome.scanned).toBeGreaterThan(50);
  });

  test("every registry and baseline entry carries a non-empty reason", () => {
    const registry = JSON.parse(
      readFileSync(join(ROOT, REGISTRY_PATH), "utf8"),
    ) as VocabularyRegistry;
    const baseline = JSON.parse(
      readFileSync(join(ROOT, BASELINE_PATH), "utf8"),
    ) as VocabularyBaseline;
    for (const token of registry.tokens) {
      expect(token.reason.trim().length).toBeGreaterThan(0);
    }
    for (const entry of baseline.entries) {
      expect(entry.path.length).toBeGreaterThan(0);
      expect(entry.text.length).toBeGreaterThan(0);
      expect(entry.reason.trim().length).toBeGreaterThan(0);
    }
  });

  test("a planted violation in a temp mirror fails by name", () => {
    const root = makeTempRoot();
    mkdirSync(join(root, ".opencode/agents"), { recursive: true });
    writeFileSync(join(root, ".opencode/agents/rogue.md"), "Run a project migration here.\n");
    const options: ScanRootOptions = { registry: EMPTY_REGISTRY, baseline: EMPTY_BASELINE };
    const outcome = scanRoot(root, options);
    expect(outcome.occurrences).toEqual([
      { path: ".opencode/agents/rogue.md", line: 1, kind: "retired-noun", match: "project" },
    ]);
  });

  test("the governed roots are the plural definition roots, and a removed root fails", () => {
    expect([...GOVERNED_MARKDOWN_ROOTS]).toEqual([
      ".opencode/agents",
      ".opencode/commands",
      ".ai/rules",
      "doc/guides",
    ]);
    expect(scanRoot(ROOT).failures).toEqual([]);

    const root = makeTempRoot();
    mkdirSync(join(root, ".opencode/agents"), { recursive: true });
    writeFileSync(join(root, ".opencode/agents/present.md"), "A clone migration.\n");
    const removed = scanRoot(root, {
      registry: EMPTY_REGISTRY,
      baseline: EMPTY_BASELINE,
    }).failures;
    expect(removed).toContain("governed root is absent or empty: .opencode/commands");
    expect(removed).toContain("governed root is absent or empty: .ai/rules");
    expect(removed).toContain("governed root is absent or empty: doc/guides");
    expect(removed).not.toContain("governed root is absent or empty: .opencode/agents");
  });

  test("a clean temp mirror passes", () => {
    const root = makeTempRoot();
    for (const relative of GOVERNED_MARKDOWN_ROOTS) {
      mkdirSync(join(root, relative), { recursive: true });
      writeFileSync(join(root, relative, "clean.md"), "Run a clone migration here.\n");
    }
    const outcome = scanRoot(root, { registry: EMPTY_REGISTRY, baseline: EMPTY_BASELINE });
    expect(outcome).toEqual({
      failures: [],
      occurrences: [],
      scanned: GOVERNED_MARKDOWN_ROOTS.length,
    });
  });
});

describe("TC-PROSCAN-002 the baseline is reason-bearing, shrink-only and stale-aware", () => {
  test("an unlisted occurrence fails", () => {
    const outcome = scan("The project migration.\n");
    expect(outcome.occurrences).toHaveLength(1);
  });

  test("a reasoned baseline entry covers exactly one occurrence (shrink-only)", () => {
    const entries = [
      {
        path: "doc/guides/example.md",
        text: "The project migration",
        reason: "names the adopter's repository in a quoted example",
      },
    ];
    expect(scan("The project migration.\n", { entries }).occurrences).toEqual([]);
    const twice = scan("The project migration.\nThe project migration.\n", { entries });
    expect(twice.occurrences).toHaveLength(1);
  });

  test("a baseline entry that no longer matches is stale", () => {
    const outcome = scan("A clone migration.\n", {
      entries: [
        {
          path: "doc/guides/example.md",
          text: "The project migration",
          reason: "stale",
        },
      ],
    });
    expect(outcome.failures.some((message) => message.includes("stale baseline entry"))).toBe(true);
  });

  test("an entry with an empty reason fails validation", () => {
    const outcome = scan("The project migration.\n", {
      entries: [
        {
          path: "doc/guides/example.md",
          text: "The project migration",
          reason: "  ",
        },
      ],
    });
    expect(outcome.failures.some((message) => message.includes("non-empty reason"))).toBe(true);
  });
});

describe("TC-PROSE-004 the matcher cases", () => {
  test("the noun is a case-insensitive whole word", () => {
    expect(scan("A Project migration.\n").occurrences).toHaveLength(1);
    expect(scan("the PROJECT is here\n").occurrences).toHaveLength(1);
  });

  test("hyphen and space are boundaries", () => {
    expect(scan("project-specific work\n").occurrences).toHaveLength(1);
    expect(scan("a project generated artifact\n").occurrences).toHaveLength(1);
  });

  test("camel compounds are not the noun", () => {
    expect(scan("const projectKey = 1; ProjectX();\n").occurrences).toEqual([]);
  });

  test("the plural projects is allowed as the retained alias or the verb", () => {
    expect(scan("The projects list and the projects you plan.\n").occurrences).toEqual([]);
  });

  test("a quoted historical title that cites its record is allowed", () => {
    expect(scan('The "project rename (GH-406)" landed.\n').occurrences).toEqual([]);
  });

  test("an environment-variable token never matches", () => {
    expect(scan("Set GOOGLE_PROJECT_ID before running.\n").occurrences).toEqual([]);
  });

  test("an external vendor noun passes only through a reasoned entry", () => {
    expect(scan("Billing for the Google Cloud project.\n").occurrences).toHaveLength(1);
    const entries = [
      {
        path: "doc/guides/example.md",
        text: "Google Cloud project",
        reason: "Google's own cloud resource, an external vendor noun",
      },
    ];
    expect(scan("Billing for the Google Cloud project.\n", { entries }).occurrences).toEqual([]);
  });

  test("tool-meaning 'the product' is flagged while the deliverable sense can be baselined", () => {
    expect(scan("Update the product with the lifecycle command.\n").occurrences).toEqual([
      { path: "doc/guides/example.md", line: 1, kind: "tool-product", match: "the product" },
    ]);
    expect(
      scan("The product we build is defined by its north star.\n", {
        entries: [
          {
            path: "doc/guides/example.md",
            text: "The product we build",
            reason: "the deliverable the adopter is building, not the tool",
          },
        ],
      }).occurrences,
    ).toEqual([]);
  });

  test("a shell script is read as comment lines and heredoc bodies only", () => {
    const script = [
      "#!/usr/bin/env bash",
      "local -r root=require_project_root",
      'echo "a project runtime string"',
      "# a project reference in a comment",
      "cat <<EOF",
      "a project sentence in a heredoc",
      "EOF",
    ].join("\n");
    expect(maskShell(script)).not.toContain("require_project_root");
    const outcome = scanProse({
      sources: [source("scripts/install.sh", script, "shell")],
      registry: EMPTY_REGISTRY,
      baseline: EMPTY_BASELINE,
    });
    expect(outcome.occurrences.map((occurrence) => occurrence.line)).toEqual([4, 6]);
  });

  test("the CLAUDE.md symlink is deduplicated against AGENTS.md", () => {
    const files = listGovernedFiles(ROOT);
    expect(files).toContain("AGENTS.md");
    expect(files).not.toContain("CLAUDE.md");
  });

  test("fenced code, inline code and link references are excluded", () => {
    expect(scan("```\na project example\n```\n").occurrences).toEqual([]);
    expect(scan("Run `the project` now.\n").occurrences).toEqual([]);
    expect(scan("See [the project guide](doc/guides/project-guide.md).\n").occurrences).toEqual([]);
  });
});

describe("TC-SCANPERF-001 / TC-DETERMINISM-001 the scan is fast and deterministic", () => {
  test("the live scan repeats identically", () => {
    expect(scanRoot(ROOT)).toEqual(scanRoot(ROOT));
  });

  test("the live scan completes under 30 seconds", () => {
    const started = performance.now();
    scanRoot(ROOT);
    expect(performance.now() - started).toBeLessThan(30_000);
  });
});
