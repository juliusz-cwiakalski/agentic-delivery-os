/**
 * GH-418 F-6, DEC-3, DEC-5 — the V1-frontmatter invariant.
 *
 * Scans `.opencode/agents` and `.opencode/commands` recursively for `*.md` and
 * refuses any file that still carries a V1 frontmatter key. Detection is
 * top-level frontmatter keys only: a nested key such as `claude.model` is not a
 * key of the file. The closed key set is file-class specific.
 *
 * Two repository-check labels exist in this check's stderr and in its tests
 * only, never in the product error table or a result-contract page:
 * `definition.frontmatter.v1-key` for a V1 key, and `definition.layout` for a
 * legacy singular directory or a declared root that is absent or empty.
 *
 * Deterministic, offline and read-only: findings sort by path, then line, then
 * key; two runs over the same tree are identical; no network module and no
 * child process are imported. The root comes from `process.cwd()` so a copied
 * tree can be mutated in a test.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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

const TOP_LEVEL_KEY = /^([A-Za-z_][A-Za-z0-9_-]*):(?:\s.*)?$/u;

/** The frontmatter lines of a file, or null when it has no closed block. */
const frontmatterLines = (
  text: string,
): readonly { readonly line: number; readonly text: string }[] => {
  const lines = text.split("\n");
  const open = lines.indexOf("---");
  if (open !== 0) return [];
  const collected: { line: number; text: string }[] = [];
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] as string;
    if (line === "---") return collected;
    collected.push({ line: index + 1, text: line });
  }
  return [];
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
    const lines = frontmatterLines(readFileSync(join(root, file), "utf8"));
    if (lines.length === 0) {
      layout.push({ path: file, detail: "the file has no closed frontmatter block" });
      continue;
    }
    for (const line of lines) {
      const match = TOP_LEVEL_KEY.exec(line.text);
      if (match === null) continue;
      const key = match[1] as string;
      if (v1Keys.includes(key)) findings.push({ path: file, line: line.line, key });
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
