/**
 * GH-418 F-6, DEC-3, DEC-5 — the V1-frontmatter invariant.
 *
 * Scans `.opencode/agents` and `.opencode/commands` recursively for `*.md` and
 * refuses any file that still carries a V1 frontmatter key. Detection is
 * top-level frontmatter keys only: a nested key such as `claude.model` is not a
 * key of the file. The closed key set is file-class specific.
 *
 * Detection is key-aware: each file's frontmatter is parsed with the `yaml`
 * package under `{ merge: true }`, so a YAML-legal quoted spelling (`"tools":`,
 * `'permission':`, `"subtask":`) and a key introduced through a `<<` merge key
 * are caught exactly as the harness reads them. The line scan is used only to
 * report the line number of a key. A frontmatter block that does not parse as a
 * YAML mapping is a layout finding, never a silent pass, and so is a `<<` merge
 * key: a definition file states each key directly, and a merge key only hides
 * one.
 *
 * Two repository-check labels exist in this check's stderr and in its tests
 * only, never in the product error table or a result-contract page:
 * `definition.frontmatter.v1-key` for a V1 key, and `definition.layout` for a
 * legacy singular directory, a declared root that is absent or empty, a
 * frontmatter block that cannot be read, or a frontmatter block that carries a
 * YAML merge key.
 *
 * Deterministic, offline and read-only: findings sort by path, then line, then
 * key; two runs over the same tree are identical; no network module and no
 * child process are imported. The root comes from `process.cwd()` so a copied
 * tree can be mutated in a test.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

export const AGENT_ROOT = ".opencode/agents";
export const COMMAND_ROOT = ".opencode/commands";

/** The legacy singular directories this invariant reports when present. */
export const LEGACY_ROOTS = [".opencode/agent", ".opencode/command"] as const;

/** The closed V1 key set for agent files (spec Appendix B). */
export const V1_AGENT_KEYS = [
  "tools",
  "permission",
  "prompt",
  "disable",
  "maxSteps",
  "temperature",
  "top_p",
  "reasoningEffort",
  "textVerbosity",
  "effort",
  "variant",
  "subtask",
] as const;

/** The closed V1 key set for command files. */
export const V1_COMMAND_KEYS = ["subtask", "variant"] as const;

export type FrontmatterFinding = {
  readonly path: string;
  readonly line: number;
  readonly key: string;
};

export type LayoutFinding = {
  readonly path: string;
  readonly detail: string;
};

export type FrontmatterScan = {
  readonly scanned: readonly string[];
  readonly keys: readonly FrontmatterFinding[];
  readonly layout: readonly LayoutFinding[];
};

type FrontmatterLine = { readonly line: number; readonly text: string };

type FrontmatterBlock = {
  readonly lines: readonly FrontmatterLine[];
  readonly text: string;
};

/**
 * The frontmatter block of a file with its line numbers, or undefined when the
 * file has no closed block. The block lines feed the line scan; their joined
 * text feeds the YAML parser.
 */
const frontmatterBlock = (text: string): FrontmatterBlock | undefined => {
  const lines = text.split("\n");
  if (lines[0] !== "---") return undefined;
  const collected: FrontmatterLine[] = [];
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) break;
    if (line === "---") {
      return { lines: collected, text: collected.map((entry) => entry.text).join("\n") };
    }
    collected.push({ line: index + 1, text: line });
  }
  return undefined;
};

/**
 * A top-level key as it appears in the raw frontmatter: bare, double-quoted or
 * single-quoted. Used for line numbers only; detection reads the parsed keys.
 */
const KEY_LINE = /^(?:"([^"]*)"|'([^']*)'|([A-Za-z_][A-Za-z0-9_-]*))\s*:(?:\s|$)/u;

/** A YAML merge key (`<<: *anchor` or `<<: [*a, *b]`), quoted or bare. */
const MERGE_KEY_LINE = /^(?:"<<"|'<<'|<<)\s*:/u;

/** The block's top-level merge-key line, if it carries one; a definition needs none. */
const mergeKeyOf = (block: FrontmatterBlock): FrontmatterLine | undefined =>
  block.lines.find((entry) => MERGE_KEY_LINE.test(entry.text));

/**
 * The reported line of a parsed key: its own line when written directly, else
 * the line of the merge key that introduced it, else the block's first line.
 */
const keyLine = (block: FrontmatterBlock, key: string, mergeLine?: number): number => {
  for (const entry of block.lines) {
    const match = KEY_LINE.exec(entry.text);
    if (match === null) continue;
    const name = match[1] ?? match[2] ?? match[3];
    if (name === key) return entry.line;
  }
  if (mergeLine !== undefined) return mergeLine;
  return block.lines[0]?.line ?? 1;
};

/**
 * The parsed top-level keys of a block, or undefined when the block is not a
 * YAML mapping. `merge: true` expands `<<` keys exactly as the harness does, so
 * a key merged into the map is a key of the file. An empty block parses to no
 * keys, not a layout failure.
 */
const parsedTopLevelKeys = (block: FrontmatterBlock): readonly string[] | undefined => {
  let parsed: unknown;
  try {
    parsed = parseYaml(block.text, { merge: true });
  } catch {
    return undefined;
  }
  if (parsed === null) return [];
  if (typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
  return Object.keys(parsed);
};

const markdownFiles = (root: string, directory: string): string[] => {
  const found: string[] = [];
  const walk = (relative: string): void => {
    let entries: { readonly name: string; isDirectory(): boolean }[];
    try {
      entries = readdirSync(join(root, directory, relative), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const next = relative.length === 0 ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else if (entry.name.endsWith(".md")) found.push(`${directory}/${next}`);
    }
  };
  walk("");
  return found.sort((left, right) => left.localeCompare(right));
};

const scanClass = (
  root: string,
  directory: string,
  v1Keys: readonly string[],
  layout: LayoutFinding[],
  scanned: string[],
): FrontmatterFinding[] => {
  const files = markdownFiles(root, directory);
  if (files.length === 0) {
    layout.push({ path: directory, detail: "the declared root is absent or empty" });
    return [];
  }
  const findings: FrontmatterFinding[] = [];
  for (const file of files) {
    scanned.push(file);
    const block = frontmatterBlock(readFileSync(join(root, file), "utf8"));
    if (block === undefined) {
      layout.push({ path: file, detail: "the file has no closed frontmatter block" });
      continue;
    }
    const merge = mergeKeyOf(block);
    if (merge !== undefined) {
      layout.push({
        path: file,
        detail: `the frontmatter carries a YAML merge key (<<) at line ${merge.line}; a definition states each key directly`,
      });
    }
    const keys = parsedTopLevelKeys(block);
    if (keys === undefined) {
      layout.push({ path: file, detail: "the frontmatter block does not parse as a YAML mapping" });
      continue;
    }
    for (const key of keys) {
      if (!v1Keys.includes(key)) continue;
      findings.push({ path: file, line: keyLine(block, key, merge?.line), key });
    }
  }
  return findings;
};

/** Scan one tree and return the report; the caller decides the exit code. */
export const scanFrontmatter = (root: string = process.cwd()): FrontmatterScan => {
  const layout: LayoutFinding[] = [];
  const scanned: string[] = [];
  const keys: FrontmatterFinding[] = [
    ...scanClass(root, AGENT_ROOT, V1_AGENT_KEYS, layout, scanned),
    ...scanClass(root, COMMAND_ROOT, V1_COMMAND_KEYS, layout, scanned),
  ];
  for (const legacy of LEGACY_ROOTS) {
    if (existsSync(join(root, legacy))) {
      layout.push({ path: legacy, detail: "a legacy singular definition directory exists" });
    }
  }
  keys.sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.line - right.line ||
      left.key.localeCompare(right.key),
  );
  layout.sort((left, right) => left.path.localeCompare(right.path));
  return { scanned: scanned.sort((left, right) => left.localeCompare(right)), keys, layout };
};

if (import.meta.main) {
  const report = scanFrontmatter();
  for (const finding of report.keys) {
    process.stderr.write(
      `definition.frontmatter.v1-key: ${finding.path}:${finding.line}: ${finding.key} is a V1 frontmatter key; convert the file wholly to V2\n`,
    );
  }
  for (const finding of report.layout) {
    process.stderr.write(`definition.layout: ${finding.path}: ${finding.detail}\n`);
  }
  const violations = report.keys.length + report.layout.length;
  if (violations > 0) {
    process.stderr.write(`v1-frontmatter: ${violations} violation(s)\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(
      `v1-frontmatter: ${report.scanned.length} definition file(s) scanned, 0 violation(s)\n`,
    );
  }
}
