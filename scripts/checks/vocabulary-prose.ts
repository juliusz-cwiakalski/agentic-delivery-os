/**
 * GH-408 F-7 / F-9 / ODR-0007 DC-7 — the prose vocabulary scan.
 *
 * The governed surfaces are the owner's exact set: `.opencode/agents/**`,
 * `.opencode/commands/**`, `.ai/rules/**`, `doc/guides/**`, the root `AGENTS.md`
 * (with the tracked `CLAUDE.md` symlink deduplicated against it), and
 * `scripts/install.sh`. The scan reports every unlisted retired-noun `project`
 * occurrence and every unlisted tool-meaning "the product" occurrence.
 *
 * Matcher (spec F-7): the retired noun is a case-insensitive whole word;
 * space, punctuation and hyphen are boundaries; camel compounds (`projectKey`,
 * `ProjectX`) are not the noun; the plural `projects` is allowed as the
 * retained alias or the English verb; `Jira project` and `GitHub Project` are
 * allowed; a quoted title that cites a record or ticket is allowed; a URL or a
 * path is allowed. Front matter, fenced code blocks, inline code spans (a span
 * may cross a line break), HTML comments, URLs and docs/wiki link references
 * are excluded. Shell scripts are read as comment lines plus heredoc bodies
 * only, so identifiers and runtime strings never match.
 *
 * The allow-list registry holds retained aliases and machine tokens (for
 * example `project-generated`). The shrink-only baseline holds every residual
 * allowed occurrence with a non-empty reason. A baseline entry that no longer
 * matches is stale and fails the check; an unlisted occurrence fails the check.
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

export const REGISTRY_PATH = "scripts/checks/vocabulary-prose.registry.json";
export const BASELINE_PATH = "scripts/checks/vocabulary-prose.baseline.json";
export const SCHEMA_VERSION = "vocabulary-prose.baseline.v1";
export const REGISTRY_SCHEMA_VERSION = "vocabulary-prose.registry.v1";

/** The markdown roots of the governed set. */
export const GOVERNED_MARKDOWN_ROOTS = [
  ".opencode/agents",
  ".opencode/commands",
  ".ai/rules",
  "doc/guides",
] as const;

/** The standalone governed files, plus the deduplicated symlink. */
export const GOVERNED_STANDALONE_FILES = ["AGENTS.md", "scripts/install.sh"] as const;
export const DEDUPED_SYMLINK = "CLAUDE.md";

export const REGISTRY_KINDS = ["machine-token", "retained-alias"] as const;
export type RegistryKind = (typeof REGISTRY_KINDS)[number];

export type RegistryToken = {
  readonly kind: RegistryKind;
  readonly text: string;
  readonly reason: string;
};

export type VocabularyRegistry = {
  readonly schemaVersion: string;
  readonly tokens: readonly RegistryToken[];
};

export type BaselineEntry = {
  readonly path: string;
  readonly text: string;
  readonly reason: string;
};

export type VocabularyBaseline = {
  readonly schemaVersion: string;
  readonly entries: readonly BaselineEntry[];
};

export type ProseSource = {
  readonly path: string;
  readonly text: string;
  readonly kind: "markdown" | "shell";
};

export type ProseOccurrence = {
  readonly path: string;
  readonly line: number;
  readonly kind: "retired-noun" | "tool-product";
  readonly match: string;
};

export type ProseOutcome = {
  readonly failures: readonly string[];
  readonly occurrences: readonly ProseOccurrence[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const replaceWithSpaces = (text: string): string => text.replace(/[^\n]/gu, " ");

const maskRange = (text: string, start: number, end: number): string =>
  text.slice(0, start) + replaceWithSpaces(text.slice(start, end)) + text.slice(end);

/** Mask the YAML front matter block when the document starts with one. */
const maskFrontMatter = (text: string): string => {
  if (!text.startsWith("---")) return text;
  const firstBreak = text.indexOf("\n");
  if (firstBreak === -1) return text;
  const close = text.indexOf("\n---", firstBreak);
  if (close === -1) return text;
  const end = text.indexOf("\n", close + 4);
  return maskRange(text, 0, end === -1 ? text.length : end);
};

/** Mask fenced code blocks (``` or ~~~), preserving line numbering. */
const maskFences = (text: string): string => {
  const lines = text.split("\n");
  let fence: string | null = null;
  const masked = lines.map((line) => {
    const match = line.match(/^\s*(`{3,}|~{3,})/u);
    if (match) {
      const marker = (match[1] as string)[0] as string;
      if (fence === null) {
        fence = marker;
      } else if (fence === marker) {
        fence = null;
      }
      return " ".repeat(line.length);
    }
    return fence === null ? line : " ".repeat(line.length);
  });
  return masked.join("\n");
};

/** Mask inline code spans, including spans that cross a line break. */
const maskInlineCode = (text: string): string => {
  let out = text;
  let cursor = 0;
  while (cursor < out.length) {
    const open = out.indexOf("`", cursor);
    if (open === -1) break;
    let run = 0;
    while (out[open + run] === "`") run += 1;
    const closing = "`".repeat(run);
    const end = out.indexOf(closing, open + run);
    if (end === -1) break;
    out = maskRange(out, open, end + run);
    cursor = end + run;
  }
  return out;
};

const maskQuotedHistoricalTitles = (text: string): string =>
  text.replace(/"[^"\n]*(?:GH|ODR|TDR|PDR|BDR|ADR)-\d+[^"\n]*"/gu, (match) =>
    replaceWithSpaces(match),
  );

/** Mask everything markdown syntax excludes from the prose surface. */
export const maskMarkdown = (text: string): string => {
  let out = maskFrontMatter(text);
  out = maskFences(out);
  out = maskInlineCode(out);
  out = out.replace(/<!--[\s\S]*?-->/gu, (match) => replaceWithSpaces(match));
  out = out.replace(/\[\[[^\]]*\]\]/gu, (match) => replaceWithSpaces(match));
  out = out.replace(/\[[^\]]*\]\([^)]*\)/gu, (match) => replaceWithSpaces(match));
  out = out.replace(/https?:\/\/\S+/gu, (match) => replaceWithSpaces(match));
  out = out.replace(/[A-Za-z0-9_.~@<>-]+\/[A-Za-z0-9_./~@<>-]+/gu, (match) =>
    replaceWithSpaces(match),
  );
  out = maskQuotedHistoricalTitles(out);
  return out;
};

/** Extract shell prose: comment lines plus heredoc bodies only. */
export const maskShell = (text: string): string => {
  const lines = text.split("\n");
  let heredoc: string | null = null;
  const kept = lines.map((line) => {
    if (heredoc !== null) {
      if (line.trim() === heredoc) {
        heredoc = null;
        return " ".repeat(line.length);
      }
      return line;
    }
    if (/^\s*#/u.test(line)) return line;
    const opener = line.match(/<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/u);
    if (opener) {
      heredoc = opener[1] as string;
    }
    return " ".repeat(line.length);
  });
  return kept.join("\n");
};

/** Apply the whole-word matcher to masked prose and return line-precise hits. */
const matchMasked = (path: string, masked: string): ProseOccurrence[] => {
  const occurrences: ProseOccurrence[] = [];
  const collect = (pattern: RegExp, kind: ProseOccurrence["kind"]): void => {
    for (const match of masked.matchAll(pattern)) {
      const at = match.index ?? 0;
      const line = masked.slice(0, at).split("\n").length;
      occurrences.push({ path, line, kind, match: match[0] });
    }
  };
  collect(/\bproject\b/giu, "retired-noun");
  collect(/\bthe product\b/giu, "tool-product");
  return occurrences;
};

/** Validate the allow-list registry, failing closed. */
export const validateRegistry = (value: unknown): string[] => {
  const failures: string[] = [];
  if (!isRecord(value)) return ["registry must be a JSON object"];
  if (value.schemaVersion !== REGISTRY_SCHEMA_VERSION) {
    failures.push(`registry schemaVersion must be ${REGISTRY_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(value.tokens)) {
    failures.push("registry tokens must be a list of { kind, text, reason } objects");
    return failures;
  }
  for (const [index, token] of value.tokens.entries()) {
    const label = isRecord(token) && isNonEmptyString(token.text) ? token.text : `#${index}`;
    if (!isRecord(token)) {
      failures.push(`registry token ${label} must be an object with kind, text and reason`);
      continue;
    }
    if (!(REGISTRY_KINDS as readonly string[]).includes(String(token.kind))) {
      failures.push(`registry token ${label} must be one of ${REGISTRY_KINDS.join(", ")}`);
    }
    if (!isNonEmptyString(token.text)) {
      failures.push(`registry token ${label} must carry a non-empty text`);
    }
    if (!isNonEmptyString(token.reason)) {
      failures.push(`registry token ${label} must carry a non-empty reason`);
    }
  }
  return failures;
};

/** Validate the shrink-only occurrence baseline, failing closed. */
export const validateBaseline = (value: unknown): string[] => {
  const failures: string[] = [];
  if (!isRecord(value)) return ["baseline must be a JSON object"];
  if (value.schemaVersion !== SCHEMA_VERSION) {
    failures.push(`baseline schemaVersion must be ${SCHEMA_VERSION}`);
  }
  if (!Array.isArray(value.entries)) {
    failures.push("baseline entries must be a list of { path, text, reason } objects");
    return failures;
  }
  for (const [index, entry] of value.entries.entries()) {
    const label = isRecord(entry) && isNonEmptyString(entry.path) ? entry.path : `#${index}`;
    if (!isRecord(entry)) {
      failures.push(`baseline entry ${label} must be an object with path, text and reason`);
      continue;
    }
    if (!isNonEmptyString(entry.path)) {
      failures.push(`baseline entry ${label} must carry a non-empty path`);
    }
    if (!isNonEmptyString(entry.text)) {
      failures.push(`baseline entry ${label} must carry a non-empty text`);
    }
    if (!isNonEmptyString(entry.reason)) {
      failures.push(`baseline entry ${label} must carry a non-empty reason`);
    }
  }
  return failures;
};

export type ScanProseInput = {
  readonly sources: readonly ProseSource[];
  readonly registry: VocabularyRegistry;
  readonly baseline: VocabularyBaseline;
};

/** The pure scan over injected prose sources. */
export const scanProse = (input: ScanProseInput): ProseOutcome => {
  const failures = [...validateRegistry(input.registry), ...validateBaseline(input.baseline)];
  if (failures.length > 0) return { failures, occurrences: [] };

  const registryTexts = input.registry.tokens
    .map((token) => token.text)
    .filter((text) => text.length > 0)
    .sort((left, right) => right.length - left.length);
  const byPath = new Map<string, BaselineEntry[]>();
  for (const entry of input.baseline.entries) {
    const list = byPath.get(entry.path) ?? [];
    list.push(entry);
    byPath.set(entry.path, list);
  }

  const present = new Set(input.sources.map((source) => source.path));
  for (const path of [...byPath.keys()].sort()) {
    if (!present.has(path)) {
      failures.push(`stale baseline entry ${path}: the file is not on the governed surface`);
    }
  }

  const occurrences: ProseOccurrence[] = [];
  for (const source of [...input.sources].sort((left, right) =>
    left.path.localeCompare(right.path),
  )) {
    let masked = source.kind === "shell" ? maskShell(source.text) : maskMarkdown(source.text);
    for (const text of registryTexts) {
      const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "giu");
      masked = masked.replace(pattern, (match) => replaceWithSpaces(match));
    }
    // The tracker's own word and the platform's own resource are allowed senses.
    masked = masked.replace(/\bJira\s+projects?\b/giu, (match) => replaceWithSpaces(match));
    masked = masked.replace(/\bGitHub\s+Projects?\b/giu, (match) => replaceWithSpaces(match));
    for (const entry of byPath.get(source.path) ?? []) {
      const at = masked.toLowerCase().indexOf(entry.text.toLowerCase());
      if (at === -1) {
        failures.push(
          `stale baseline entry ${source.path}: ${JSON.stringify(entry.text)} no longer matches`,
        );
        continue;
      }
      masked = maskRange(masked, at, at + entry.text.length);
    }
    occurrences.push(...matchMasked(source.path, masked));
  }

  occurrences.sort((left, right) =>
    left.path === right.path ? left.line - right.line : left.path.localeCompare(right.path),
  );
  return { failures, occurrences };
};

const walkMarkdown = (root: string, relative: string): string[] => {
  const directory = join(root, relative);
  if (!existsSync(directory)) return [];
  const files: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const child = join(current, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.name.endsWith(".md")) files.push(child);
    }
  };
  walk(directory);
  return files;
};

/** The governed files at a root, sorted, with the CLAUDE.md symlink deduped. */
export const listGovernedFiles = (root: string): string[] => {
  const files: string[] = [];
  for (const relative of GOVERNED_MARKDOWN_ROOTS) {
    files.push(...walkMarkdown(root, relative));
  }
  for (const relative of GOVERNED_STANDALONE_FILES) {
    const path = join(root, relative);
    if (existsSync(path)) files.push(path);
  }
  const claude = join(root, DEDUPED_SYMLINK);
  if (existsSync(claude)) {
    try {
      const agents = join(root, "AGENTS.md");
      if (!existsSync(agents) || realpathSync(claude) !== realpathSync(agents)) {
        files.push(claude);
      }
    } catch {
      files.push(claude);
    }
  }
  return files
    .map((file) =>
      file
        .slice(root.length + 1)
        .split("\\")
        .join("/"),
    )
    .sort();
};

export type ScanRootOptions = {
  /** Test seam: replace the governed-file enumeration. */
  readonly listFiles?: (root: string) => readonly string[];
  /** Test seam: replace source reads. */
  readonly readText?: (root: string, path: string) => string;
  /** Test seam: replace the committed registry. */
  readonly registry?: VocabularyRegistry;
  /** Test seam: replace the committed baseline. */
  readonly baseline?: VocabularyBaseline;
};

export type ScanRootOutcome = ProseOutcome & {
  readonly scanned: number;
};

const EMPTY_REGISTRY: VocabularyRegistry = {
  schemaVersion: REGISTRY_SCHEMA_VERSION,
  tokens: [],
};
const EMPTY_BASELINE: VocabularyBaseline = { schemaVersion: SCHEMA_VERSION, entries: [] };

const readJson = <T>(root: string, path: string): { value: T } | { failure: string } => {
  try {
    return { value: JSON.parse(readFileSync(join(root, path), "utf8")) as T };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { failure: `cannot read ${path}: ${reason}` };
  }
};

/**
 * A declared governed markdown root that is absent or empty is a finding, never
 * a silent pass (AC-16): an empty root would otherwise scan zero files and
 * report success. The coverage rides `scanRoot().failures`, so a programmatic
 * consumer and the CLI entry share one code path.
 */
const missingGovernedRoots = (listed: readonly string[]): string[] =>
  GOVERNED_MARKDOWN_ROOTS.filter(
    (relative) => !listed.some((path) => path === relative || path.startsWith(`${relative}/`)),
  ).map((relative) => `governed root is absent or empty: ${relative}`);

/** The read-only real-tree scan. */
export const scanRoot = (root: string, options: ScanRootOptions = {}): ScanRootOutcome => {
  const paths = (options.listFiles ?? listGovernedFiles)(root);
  const coverage = missingGovernedRoots(paths);

  const registryRead = options.registry
    ? { value: options.registry }
    : readJson<VocabularyRegistry>(root, REGISTRY_PATH);
  if ("failure" in registryRead) {
    return { failures: [...coverage, registryRead.failure], occurrences: [], scanned: 0 };
  }
  const baselineRead = options.baseline
    ? { value: options.baseline }
    : readJson<VocabularyBaseline>(root, BASELINE_PATH);
  if ("failure" in baselineRead) {
    return { failures: [...coverage, baselineRead.failure], occurrences: [], scanned: 0 };
  }

  const readText =
    options.readText ??
    ((dir: string, path: string): string => readFileSync(join(dir, path), "utf8"));
  const sources: ProseSource[] = [];
  for (const path of paths) {
    try {
      sources.push({
        path,
        text: readText(root, path),
        kind: path.endsWith(".sh") ? "shell" : "markdown",
      });
    } catch {
      // A file vanishing between listing and reading is skipped: the next run
      // re-lists the tree.
    }
  }
  const outcome = scanProse({
    sources,
    registry: registryRead.value ?? EMPTY_REGISTRY,
    baseline: baselineRead.value ?? EMPTY_BASELINE,
  });
  return {
    failures: [...coverage, ...outcome.failures],
    occurrences: outcome.occurrences,
    scanned: sources.length,
  };
};

const occurrenceMessage = (occurrence: ProseOccurrence): string =>
  `${occurrence.path}:${occurrence.line}: unlisted ${occurrence.kind === "retired-noun" ? "retired noun" : "tool-meaning phrase"} ${JSON.stringify(occurrence.match)} (${BASELINE_PATH})`;

if (import.meta.main) {
  const outcome = scanRoot(process.cwd());
  for (const failure of outcome.failures) {
    console.error(`FAIL vocabulary-prose: ${failure}`);
  }
  for (const occurrence of outcome.occurrences) {
    console.error(`FAIL vocabulary-prose: ${occurrenceMessage(occurrence)}`);
  }
  if (outcome.failures.length > 0 || outcome.occurrences.length > 0) process.exit(1);
  console.log(
    `OK vocabulary-prose: ${outcome.scanned} governed file(s) scanned, 0 unlisted occurrences`,
  );
}
