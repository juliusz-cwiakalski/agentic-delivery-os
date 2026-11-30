/**
 * GH-406 F-7 / GH-408 F-8 / ODR-0007 DC-10 — the new-code naming fence.
 *
 * A SOURCE FILE that did not exist at the committed base constant
 * (`scripts/checks/new-code-naming.baseline.json` `baseCommit`) may not contain
 * any of the three bare tokens `projectKey`, `repoKey`, `groupKey`, nor any
 * identifier whose camel, snake or kebab segment is the retired noun
 * `project`, unless a committed baseline entry covers it. The governed surface
 * is the declared SOURCE-FILE set only — TypeScript under `packages/**`,
 * `tests/**`, and `scripts/checks/**` (`.ts` plus `.tsx` where present).
 * Markdown, JSON, YAML, config, generated trees, and `tmp/**` are never swept.
 *
 * Identifier segments are read from code: comments and string/template
 * literals are masked first, so the delivered alias tokens that appear in a
 * comment or a payload string are prose, not code names. Bare tokens are read
 * from the raw text (the fence must see the literals it refuses). Tracker
 * words (`jiraProject`, `githubProject`, `jiraProjectKey`) are exempt.
 *
 * Pre-base files are exempt and no per-file counts are consulted for them: the
 * rule is file-existence-at-the-pinned-base based, so it stays a legal
 * permanent invariant after merge. The whole-tree head scan (a separate test)
 * additionally uses the committed entries as the exact allow-list for every
 * bare-token speller in the current tree.
 *
 * The baseline is shrink-only and reason-bearing: every entry carries exactly
 * one category (`fence-self`, `alias-renderer`, `persistence-boundary`,
 * `persisted-name-pin`) and a non-empty reason. A stale entry — off the
 * governed surface, missing at the current tree, or carrying none of the
 * governed tokens — fails the check. The core accepts injected file/baseline
 * inputs (test seam) so mutation cases need no repository writes.
 *
 * The pinned base is re-pointed only deliberately, through review, by changing
 * the baseline's `baseCommit` and the exported constant together; an
 * unreachable base fails closed.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const BASELINE_PATH = "scripts/checks/new-code-naming.baseline.json";
export const SCHEMA_VERSION = "new-code-naming.baseline.v2";
export const CHECK_MODULE_PATH = "scripts/checks/new-code-naming.ts";

/**
 * The committed base constant (the GH-408 base recorded in the phase-1
 * pm-notes entry). The check asserts tree-vs-pinned-base — a legal permanent
 * invariant — never a moving-base diff. Keep in deliberate review-visible
 * lockstep with the baseline's `baseCommit` field.
 */
export const BASE_COMMIT = "51923fbf1b3e186c64d73f1b31aebf075d555502";

/** The three bare tokens the fence refuses. */
export const TOKENS = ["projectKey", "repoKey", "groupKey"] as const;
export type NamingToken = (typeof TOKENS)[number];

/** The retired noun whose camel/snake/kebab segment new code may not name. */
export const RETIRED_NOUN = "project";

/** Identifiers naming the tracker's own word; exempt from the segment rule. */
export const TRACKER_WORDS = ["jiraProject", "githubProject", "jiraProjectKey"] as const;

/** The four allow-list categories (AC-F8-5; ODR-0007 DC-10). */
export const CATEGORIES = [
  "fence-self",
  "alias-renderer",
  "persistence-boundary",
  "persisted-name-pin",
] as const;
export type NamingCategory = (typeof CATEGORIES)[number];

/** The declared SOURCE-FILE scan roots (docs, JSON, YAML are never swept). */
export const SURFACE_ROOTS = ["packages", "tests", "scripts/checks"] as const;

/** The swept extensions: TypeScript source files only. */
export const SURFACE_EXTENSIONS = [".ts", ".tsx"] as const;

/** Path segments never swept even when git lists them. */
const SKIP_SEGMENTS = new Set(["node_modules", "dist", "tmp"]);

export type NamingBaselineEntry = {
  readonly path: string;
  readonly category: NamingCategory;
  readonly reason: string;
};

export type NamingBaseline = {
  readonly schemaVersion: string;
  readonly baseCommit: string;
  readonly tokens: readonly string[];
  readonly entries: readonly NamingBaselineEntry[];
};

export type NamingSourceFile = {
  readonly path: string;
  readonly text: string;
};

export type NamingInput = {
  /** Paths present at the pinned base commit; exempt, no counts consulted. */
  readonly baseFiles: ReadonlySet<string>;
  readonly baseline: NamingBaseline;
  readonly files: readonly NamingSourceFile[];
};

export type NamingViolation = {
  readonly file: string;
  readonly line: number;
  readonly kind: "bare-token" | "retired-segment";
  readonly token: string;
};

export type NamingOutcome = {
  readonly failures: readonly string[];
  readonly violations: readonly NamingViolation[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const isFullSha = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{40}$/.test(value);

const isCategory = (value: unknown): value is NamingCategory =>
  typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);

/** Whether a relative path sits on the declared SOURCE-FILE surface. */
export const isGovernedPath = (path: string): boolean => {
  if (!SURFACE_EXTENSIONS.some((extension) => path.endsWith(extension))) return false;
  if (path.split("/").some((segment) => SKIP_SEGMENTS.has(segment))) return false;
  return SURFACE_ROOTS.some((root) => path.startsWith(`${root}/`));
};

/** Identifier characters that make a token occurrence non-bare on either side. */
const isTokenCharacter = (character: string | undefined): boolean =>
  character !== undefined && /[A-Za-z0-9_$]/.test(character);

/**
 * The 1-based line numbers carrying at least one BARE occurrence of any of the
 * given tokens: delimited from identifier characters on both sides, so
 * `xprojectKey` and `projectKeySuffix` are one identifier, not the bare token.
 */
export const findTokenLines = (text: string, token: string): number[] => {
  const lines: number[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    let from = 0;
    for (;;) {
      const at = line.indexOf(token, from);
      if (at === -1) break;
      const afterIndex = at + token.length;
      const before = at === 0 ? undefined : line[at - 1];
      const after = afterIndex >= line.length ? undefined : line[afterIndex];
      if (!isTokenCharacter(before) && !isTokenCharacter(after)) {
        lines.push(index + 1);
        break;
      }
      from = at + 1;
    }
  }
  return lines;
};

/** The 1-based line numbers of every bare SUT token occurrence. */
export const findBareTokenLines = (
  text: string,
  tokens: readonly string[] = TOKENS,
): NamingViolation[] => {
  const violations: NamingViolation[] = [];
  for (const token of tokens) {
    for (const line of findTokenLines(text, token)) {
      violations.push({ file: "", line, kind: "bare-token", token });
    }
  }
  return violations;
};

/**
 * Mask comments and string/template literals with spaces, preserving newlines
 * and character positions so line numbers stay accurate. Code identifiers are
 * what remains; prose and payload strings are not identifiers.
 */
export const maskNonCode = (text: string): string => {
  let out = "";
  let index = 0;
  const blank = (character: string): string => (character === "\n" ? "\n" : " ");
  while (index < text.length) {
    const character = text[index] as string;
    const next = text[index + 1];
    if (character === "/" && next === "/") {
      while (index < text.length && text[index] !== "\n") {
        out += " ";
        index += 1;
      }
      continue;
    }
    if (character === "/" && next === "*") {
      out += "  ";
      index += 2;
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) {
        out += blank(text[index] as string);
        index += 1;
      }
      if (index < text.length) {
        out += "  ";
        index += 2;
      }
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      const quote = character;
      out += " ";
      index += 1;
      while (index < text.length) {
        const current = text[index] as string;
        if (current === "\\") {
          out += " ";
          index += 1;
          if (index < text.length) {
            out += blank(text[index] as string);
            index += 1;
          }
          continue;
        }
        if (current === quote) {
          out += " ";
          index += 1;
          break;
        }
        if (current === "\n" && quote !== "`") break;
        out += blank(current);
        index += 1;
      }
      continue;
    }
    out += character;
    index += 1;
  }
  return out;
};

/**
 * Split an identifier into lower-cased segments across camel humps, snake
 * underscores, kebab hyphens, and dots. Exported for the segment-rule tests.
 */
export const identifierSegments = (identifier: string): string[] =>
  identifier
    .replace(/([a-z0-9])([A-Z])/gu, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/gu, "$1 $2")
    .split(/[_\s.-]+/u)
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.toLowerCase());

const isTrackerIdentifier = (identifier: string): boolean => {
  if ((TRACKER_WORDS as readonly string[]).includes(identifier)) return true;
  const segments = identifierSegments(identifier);
  return segments.includes("jira") || segments.includes("github");
};

/** Whether an identifier carries the retired noun as one of its segments. */
export const hasRetiredSegment = (identifier: string): boolean =>
  !isTrackerIdentifier(identifier) && identifierSegments(identifier).includes(RETIRED_NOUN);

const CODE_IDENTIFIER = /[A-Za-z_$][A-Za-z0-9_$]*(?:-[A-Za-z0-9_$]+)*/gu;

/**
 * The 1-based lines carrying an identifier whose camel/snake/kebab segment is
 * the retired noun. Comments and strings are masked first, so only code names
 * are governed; tracker words are exempt.
 */
export const findRetiredIdentifiers = (text: string): NamingViolation[] => {
  const masked = maskNonCode(text);
  const violations: NamingViolation[] = [];
  let line = 1;
  let lineStart = 0;
  for (const match of masked.matchAll(CODE_IDENTIFIER)) {
    const identifier = match[0];
    if (!hasRetiredSegment(identifier)) continue;
    const at = match.index ?? 0;
    while (lineStart <= at) {
      const newline = masked.indexOf("\n", lineStart);
      if (newline === -1 || newline >= at) break;
      lineStart = newline + 1;
      line += 1;
    }
    violations.push({ file: "", line, kind: "retired-segment", token: identifier });
  }
  return violations;
};

/** Baseline validation, failing closed in a pinned order (NFR-5, AC-F8-3). */
export const validateBaseline = (value: unknown): string[] => {
  const failures: string[] = [];
  if (!isRecord(value)) return ["baseline must be a JSON object"];

  if (value.schemaVersion !== SCHEMA_VERSION) {
    failures.push(`baseline schemaVersion must be ${SCHEMA_VERSION}`);
  }
  if (!isFullSha(value.baseCommit)) {
    failures.push(
      "invalid baseCommit: must be a full 40-character commit SHA (never a branch, tag, or moving ref)",
    );
  }
  if (
    !Array.isArray(value.tokens) ||
    value.tokens.length !== TOKENS.length ||
    !TOKENS.every((token) => value.tokens.includes(token))
  ) {
    failures.push(`baseline tokens must be exactly ${TOKENS.join(", ")}`);
  }

  const entries = value.entries;
  if (!Array.isArray(entries)) {
    failures.push("baseline entries must be a list of { path, category, reason } objects");
    return failures;
  }
  const seen = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    const label = isRecord(entry) && isNonEmptyString(entry.path) ? entry.path : `#${index}`;
    if (!isRecord(entry)) {
      failures.push(`baseline entry ${label} must be an object with path, category and reason`);
      continue;
    }
    if (!isNonEmptyString(entry.path) || !isGovernedPath(entry.path)) {
      failures.push(
        `baseline entry ${label} must name a source file on the declared surface (${SURFACE_ROOTS.join(", ")}; ${SURFACE_EXTENSIONS.join("/")})`,
      );
    }
    if (!isCategory(entry.category)) {
      failures.push(
        `baseline entry ${label} must carry exactly one category (${CATEGORIES.join(", ")})`,
      );
    }
    if (!isNonEmptyString(entry.reason)) {
      failures.push(`baseline entry ${label} must carry a non-empty reason (NFR-5)`);
    }
    if (isNonEmptyString(entry.path)) {
      if (seen.has(entry.path)) {
        failures.push(`baseline entry ${label} is duplicated`);
      }
      seen.add(entry.path);
    }
  }
  return failures;
};

/**
 * The pure rule over injected inputs: a post-base file carrying a bare token
 * or a retired-noun segment without a covering baseline entry violates; a
 * pre-base file is exempt and no per-file counts are read for it.
 */
export const scanNaming = (input: NamingInput): NamingOutcome => {
  const failures = validateBaseline(input.baseline);
  const violations: NamingViolation[] = [];
  if (failures.length > 0) return { failures, violations };

  const covered = new Set(
    input.baseline.entries.map((entry) => entry.path as string).filter((path) => path.length > 0),
  );
  for (const file of input.files) {
    if (!isGovernedPath(file.path)) continue;
    if (input.baseFiles.has(file.path)) continue;
    if (covered.has(file.path)) continue;
    for (const violation of findBareTokenLines(file.text)) {
      violations.push({ ...violation, file: file.path });
    }
    for (const violation of findRetiredIdentifiers(file.text)) {
      // A bare token is already reported by the token rule above; do not
      // double-report the same occurrence as a retired-noun segment.
      if ((TOKENS as readonly string[]).includes(violation.token)) continue;
      violations.push({ ...violation, file: file.path });
    }
  }
  return { failures, violations };
};

/**
 * Stale entries: an entry off the governed surface, missing at the current
 * tree, or carrying none of the governed tokens is an error, never a silent
 * allowance (AC-F8-5). `readText` returns undefined for a missing file.
 */
export const findStaleEntries = (
  entries: readonly NamingBaselineEntry[],
  readText: (path: string) => string | undefined,
): string[] => {
  const failures: string[] = [];
  for (const entry of entries) {
    if (!isGovernedPath(entry.path)) continue;
    const text = readText(entry.path);
    if (text === undefined) {
      failures.push(
        `stale baseline entry ${entry.path}: the file does not exist on the governed surface`,
      );
      continue;
    }
    const carriesBare = findBareTokenLines(text).length > 0;
    const carriesRetired = findRetiredIdentifiers(text).length > 0;
    if (!carriesBare && !carriesRetired) {
      failures.push(`stale baseline entry ${entry.path}: carries none of the governed tokens`);
    }
  }
  return failures;
};

const listBaseFiles = (
  root: string,
): { readonly files: ReadonlySet<string> } | { readonly failure: string } => {
  const result = spawnSync("git", ["ls-tree", "-r", "--name-only", BASE_COMMIT], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    return {
      failure: `missing or unreachable base commit ${BASE_COMMIT}; the naming check fails closed (the constant is re-pointed only deliberately through review)`,
    };
  }
  return { files: new Set((result.stdout ?? "").split("\n").filter((line) => line.length > 0)) };
};

/**
 * Tracked plus untracked-but-not-ignored files on the declared surface; the
 * ignored `tmp/`, `dist/`, and `node_modules/` trees never enter the scan.
 */
export const listGovernedFiles = (root: string): string[] => {
  const result = spawnSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...SURFACE_ROOTS],
    { cwd: root, encoding: "utf8" },
  );
  if (result.status !== 0) return [];
  return (result.stdout ?? "")
    .split("\0")
    .filter((file) => file.length > 0)
    .filter((file) => isGovernedPath(file))
    .sort();
};

export type ScanTreeOptions = {
  /** Test seam: replace the git base-commit resolution. */
  readonly resolveBaseFiles?: (
    root: string,
  ) => { readonly files: ReadonlySet<string> } | { readonly failure: string };
  /** Test seam: replace the governed-file enumeration. */
  readonly listFiles?: (root: string) => readonly string[];
  /** Test seam: replace the committed baseline document. */
  readonly baseline?: NamingBaseline;
  /** Test seam: replace per-file reads (synthetic texts, never tree writes). */
  readonly readText?: (root: string, path: string) => string;
  /** Test seam: replace the per-entry staleness read. */
  readonly readEntryText?: (root: string, path: string) => string | undefined;
};

export type ScanTreeOutcome = NamingOutcome & {
  readonly scanned: number;
  readonly baselineEntries: number;
};

/** The read-only real-tree scan: baseline authority plus the pinned base. */
export const scanTree = (root: string, options: ScanTreeOptions = {}): ScanTreeOutcome => {
  let baseline: NamingBaseline;
  try {
    baseline =
      options.baseline ??
      (JSON.parse(readFileSync(join(root, BASELINE_PATH), "utf8")) as NamingBaseline);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      failures: [`cannot read ${BASELINE_PATH}: ${reason}`],
      violations: [],
      scanned: 0,
      baselineEntries: 0,
    };
  }
  const failures = validateBaseline(baseline);
  if (baseline.baseCommit !== BASE_COMMIT) {
    failures.push(
      `baseline baseCommit ${String(baseline.baseCommit)} must equal the committed constant ${BASE_COMMIT}; re-pointing is a deliberate reviewed act, never a silent widening`,
    );
  }
  if (failures.length > 0) {
    return { failures, violations: [], scanned: 0, baselineEntries: 0 };
  }

  const resolved = (options.resolveBaseFiles ?? listBaseFiles)(root);
  if ("failure" in resolved) {
    return { failures: [resolved.failure], violations: [], scanned: 0, baselineEntries: 0 };
  }
  const paths = (options.listFiles ?? listGovernedFiles)(root);
  const readText =
    options.readText ??
    ((dir: string, path: string): string => readFileSync(join(dir, path), "utf8"));
  const files: NamingSourceFile[] = [];
  for (const path of paths) {
    try {
      files.push({ path, text: readText(root, path) });
    } catch {
      // A file vanishing between listing and reading is skipped: the next run
      // re-lists the tree.
    }
  }
  const outcome = scanNaming({ baseFiles: resolved.files, baseline, files });
  const readEntryText =
    options.readEntryText ??
    ((dir: string, path: string): string | undefined => {
      try {
        return readFileSync(join(dir, path), "utf8");
      } catch {
        return undefined;
      }
    });
  const stale = findStaleEntries(baseline.entries, (path) => readEntryText(root, path));
  return {
    failures: [...outcome.failures, ...stale],
    violations: outcome.violations,
    scanned: files.length,
    baselineEntries: baseline.entries.length,
  };
};

const violationMessage = (violation: NamingViolation): string =>
  violation.kind === "bare-token"
    ? `${violation.file}:${violation.line}: bare token ${violation.token} in a file absent at base ${BASE_COMMIT} without a ${BASELINE_PATH} entry`
    : `${violation.file}:${violation.line}: retired-noun segment in identifier ${violation.token} in a file absent at base ${BASE_COMMIT} without a ${BASELINE_PATH} entry`;

if (import.meta.main) {
  const outcome = scanTree(process.cwd());
  for (const failure of outcome.failures) {
    console.error(`FAIL new-code-naming: ${failure}`);
  }
  for (const violation of outcome.violations) {
    console.error(`FAIL new-code-naming: ${violationMessage(violation)}`);
  }
  if (outcome.failures.length > 0 || outcome.violations.length > 0) process.exit(1);
  console.log(
    `OK new-code-naming: ${outcome.scanned} governed file(s) scanned, 0 violations, ${outcome.baselineEntries} baseline entry(ies)`,
  );
}
