/**
 * The pure contract impact scan (GH-544 DEC-01, API-1).
 *
 * Derives the identifiers and exported symbols of a declared source file and
 * evaluates the reverse references a change would pin, over injected offline
 * facts only. No filesystem, network, clock or ambient global is read here;
 * production injects the bounded corpus walk behind `ImpactFacts`.
 */

/** One reference found in the tests/doc corpus linking a source identifier. */
export type ImpactReference = {
  readonly path: string;
  readonly identifier: string;
};

/** The injected offline facts the evaluator composes (DEC-01). */
export type ImpactFacts = {
  /** The text of a declared source path, or `undefined` when the path is absent. */
  readonly sourceText: (path: string) => string | undefined;
  /** The corpus paths whose whole-token text names one of the identifiers. */
  readonly referencesOf: (identifiers: readonly string[]) => readonly ImpactReference[];
};

/** One undeclared, unanswered pin: a referring file, its source and linking identifier. */
export type ImpactUndeclaredPin = {
  readonly sourcePath: string;
  readonly path: string;
  readonly identifier: string;
};

/** One explicit not-affected answer (DEC-02, `work.impactAnswers`). */
export type ImpactAnswer = {
  readonly path: string;
  readonly reason: string;
};

/** One declared work path entry the scan reads its source path and edit from. */
export type ImpactDeclaredPath = {
  readonly path: string;
  readonly edit?: string;
};

/** The evaluator input: effective work paths, pinning declarations, answers and facts. */
export type ImpactPinsInput = {
  readonly workPaths: readonly ImpactDeclaredPath[];
  readonly declaredPaths?: readonly string[];
  readonly answers?: readonly ImpactAnswer[];
  readonly facts: ImpactFacts;
};

const SOURCE_ROOTS = ["packages/", "scripts/", "schemas/", ".opencode/"] as const;

const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".yaml",
  ".yml",
  ".md",
] as const;

/** Generic language and prose tokens excluded from the identifier set (DEC-01). */
const STOP_WORDS = new Set([
  "const",
  "let",
  "var",
  "function",
  "return",
  "import",
  "export",
  "from",
  "async",
  "await",
  "interface",
  "type",
  "string",
  "number",
  "boolean",
  "object",
  "record",
  "unknown",
  "void",
  "class",
  "extends",
  "implements",
  "default",
  "switch",
  "case",
  "break",
  "continue",
  "else",
  "this",
  "super",
  "true",
  "false",
  "null",
  "undefined",
  "typeof",
  "instanceof",
  "while",
  "throw",
  "catch",
  "finally",
  "static",
  "public",
  "private",
  "protected",
  "abstract",
  "declare",
  "namespace",
  "module",
  "require",
  "readonly",
  "never",
  "symbol",
  "bigint",
  "delete",
  "yield",
  "constructor",
  "promise",
  "array",
  "enum",
  "any",
  "keyof",
  "infer",
  "satisfies",
  "exports",
  "exported",
  "description",
  "properties",
  "required",
  "additional",
  "items",
  "pattern",
  "minimum",
  "maximum",
  "minitems",
  "maxitems",
  "minlength",
  "maxlength",
  "title",
  "example",
  "examples",
  "schema",
  "version",
  "content",
  "result",
  "results",
  "error",
  "errors",
  "data",
  "value",
  "values",
  "name",
  "names",
  "path",
  "paths",
  "line",
  "lines",
  "file",
  "files",
  "text",
  "status",
  "reason",
  "detail",
  "details",
  "code",
  "codes",
  "kind",
  "refs",
  "none",
  "empty",
  "source",
  "target",
  "observed",
  "check",
  "input",
  "expected",
  "actual",
  "answer",
  "output",
  "format",
  "mode",
  "state",
  "scope",
  "goal",
  "goals",
  "work",
  "phase",
  "phases",
  "step",
  "steps",
  "verify",
  "action",
  "commands",
  "command",
  "spec",
  "specs",
  "argv",
  "exit",
  "cwd",
  "origin",
  "facts",
  "proofs",
  "tests",
  "test",
  "notes",
  "flags",
  "risks",
  "criteria",
  "decisions",
  "taken",
  "events",
  "event",
  "project",
  "repository",
  "change",
  "changes",
  "changed",
  "contract",
  "contracts",
  "docs",
  "doc",
  "document",
  "documents",
  "existing",
  "declared",
  "caller",
  "helper",
  "helpers",
  "index",
  "main",
  "create",
  "update",
  "remove",
  "read",
  "write",
  "modify",
  "added",
  "modified",
  "removed",
  "should",
  "would",
  "could",
  "when",
  "then",
  "given",
  "with",
  "that",
  "into",
  "each",
  "every",
  "only",
  "also",
  "than",
  "more",
  "most",
  "less",
  "least",
  "same",
  "other",
  "another",
  "first",
  "second",
  "third",
  "last",
  "next",
  "previous",
  "current",
  "new",
  "old",
  "all",
  "any",
  "some",
  "not",
  "must",
  "may",
  "can",
  "will",
  "need",
  "needs",
  "used",
  "uses",
  "using",
  "make",
  "made",
  "take",
  "takes",
  "there",
  "here",
  "where",
  "which",
  "what",
  "who",
  "how",
  "why",
  "yes",
  "no",
  "markdown",
  "json",
  "yaml",
  "typescript",
  "javascript",
  "bun",
  "pnpm",
  "node",
  "repo",
  "fail",
  "pass",
  "passed",
  "failed",
  "success",
  "failure",
  "invalid",
  "valid",
  "cases",
  "options",
  "option",
  "context",
  "config",
  "settings",
  "summary",
  "message",
  "messages",
  "label",
  "labels",
  "entry",
  "entries",
  "list",
  "lists",
  "item",
  "count",
  "counts",
  "total",
  "size",
  "length",
  "width",
  "height",
  "start",
  "end",
  "begin",
  "finish",
  "open",
  "close",
  "closed",
  "enabled",
  "disabled",
  "active",
  "inactive",
  "visible",
  "hidden",
  "optional",
  "present",
  "absent",
  "full",
  "partial",
  "single",
  "multiple",
  "top",
  "bottom",
  "left",
  "right",
  "before",
  "after",
  "during",
  "between",
  "within",
  "without",
  "inside",
  "outside",
  "based",
  "under",
  "over",
  "above",
  "below",
  "etc",
  "http",
  "https",
  "html",
]);

const IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/u;

const isIdentifierToken = (token: string): boolean =>
  token.length >= 4 && IDENTIFIER_PATTERN.test(token) && !STOP_WORDS.has(token.toLowerCase());

const addToken = (tokens: Set<string>, candidate: string): void => {
  const token = candidate.trim();
  if (isIdentifierToken(token)) tokens.add(token);
};

const addQuotedLiterals = (tokens: Set<string>, text: string): void => {
  for (const match of text.matchAll(/"((?:\\.|[^"\\\n])*)"/gu)) {
    const value = match[1];
    if (value !== undefined) addToken(tokens, value);
  }
  for (const match of text.matchAll(/'((?:\\.|[^'\\\n])*)'/gu)) {
    const value = match[1];
    if (value !== undefined) addToken(tokens, value);
  }
  for (const match of text.matchAll(/`((?:\\.|[^`\\])*)`/gu)) {
    const value = match[1];
    if (value !== undefined) addToken(tokens, value);
  }
};

const stripComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/(^|[^:])\/\/[^\n]*/gu, "$1");

const extractCodeIdentifiers = (text: string, tokens: Set<string>): void => {
  const code = stripComments(text);
  for (const match of code.matchAll(
    /\b(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gu,
  )) {
    const name = match[1];
    if (name !== undefined) addToken(tokens, name);
  }
  for (const match of code.matchAll(/\breadonly\s+([A-Za-z_$][A-Za-z0-9_$]*)\??\s*:/gu)) {
    const name = match[1];
    if (name !== undefined) addToken(tokens, name);
  }
  for (const match of code.matchAll(/\bexport\s+(?:type\s+)?\{([^}]*)\}/gu)) {
    const body = match[1];
    if (body === undefined) continue;
    for (const item of body.split(",")) {
      const cleaned = item.trim().replace(/^type\s+/u, "");
      if (cleaned.length === 0) continue;
      const alias = cleaned.split(/\s+as\s+/u);
      for (const part of alias) addToken(tokens, part.trim());
    }
  }
  addQuotedLiterals(tokens, text);
};

const extractJsonNode = (value: unknown, tokens: Set<string>): void => {
  if (typeof value === "string") {
    addToken(tokens, value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) extractJsonNode(item, tokens);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      addToken(tokens, key);
      extractJsonNode(item, tokens);
    }
  }
};

const extractYamlIdentifiers = (text: string, tokens: Set<string>): void => {
  for (const line of text.split("\n")) {
    const keyMatch = /^\s*(?:-\s+)?([A-Za-z_$][A-Za-z0-9_$.-]*)\s*:\s*(.*)$/u.exec(line);
    if (keyMatch !== null) {
      const key = keyMatch[1];
      const rest = keyMatch[2];
      if (key !== undefined) addToken(tokens, key);
      if (rest !== undefined) {
        const scalar = rest.replace(/\s+#.*$/u, "").trim();
        if (scalar.length > 0 && !scalar.startsWith("{") && !scalar.startsWith("[")) {
          addToken(tokens, scalar);
        }
      }
      continue;
    }
    const itemMatch = /^\s*-\s+([A-Za-z_$][A-Za-z0-9_$.-]*)\s*(?:#.*)?$/u.exec(line);
    if (itemMatch !== null) {
      const item = itemMatch[1];
      if (item !== undefined) addToken(tokens, item);
    }
  }
  for (const match of text.matchAll(/([A-Za-z_$][A-Za-z0-9_$]*)\s*:/gu)) {
    const key = match[1];
    if (key !== undefined) addToken(tokens, key);
  }
  addQuotedLiterals(tokens, text);
};

const extractJsonIdentifiers = (text: string, tokens: Set<string>): void => {
  try {
    const parsed: unknown = JSON.parse(text);
    extractJsonNode(parsed, tokens);
  } catch {
    extractYamlIdentifiers(text, tokens);
  }
};

const extractMarkdownIdentifiers = (text: string, tokens: Set<string>): void => {
  const withoutFences = text.replace(/```[\s\S]*?```/gu, " ");
  for (const match of withoutFences.matchAll(/`([^`\n]+)`/gu)) {
    const content = match[1];
    if (content === undefined) continue;
    const trimmed = content.trim();
    addToken(tokens, trimmed);
    const call = /^([A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*)\s*\(/u.exec(trimmed);
    if (call !== null) {
      const name = call[1];
      if (name !== undefined) addToken(tokens, name);
    }
  }
};

/**
 * Derive the distinct, sorted identifiers and exported symbols of one declared
 * source file from its path and text (DEC-01).
 */
export const sourceIdentifiersOf = (path: string, text: string): readonly string[] => {
  const tokens = new Set<string>();
  if (path.endsWith(".md")) {
    extractMarkdownIdentifiers(text, tokens);
  } else if (path.endsWith(".json")) {
    extractJsonIdentifiers(text, tokens);
  } else if (path.endsWith(".yaml") || path.endsWith(".yml")) {
    extractYamlIdentifiers(text, tokens);
  } else if (
    path.endsWith(".ts") ||
    path.endsWith(".tsx") ||
    path.endsWith(".js") ||
    path.endsWith(".mjs") ||
    path.endsWith(".cjs")
  ) {
    extractCodeIdentifiers(text, tokens);
  }
  return [...tokens].sort();
};

const skipPathSegment = (path: string): boolean =>
  path.startsWith("node_modules/") ||
  path.startsWith("dist/") ||
  path.startsWith(".git/") ||
  path.includes("/node_modules/") ||
  path.includes("/dist/") ||
  path.includes("/.git/");

const isDeclaredSourcePath = (path: string): boolean => {
  if (skipPathSegment(path)) return false;
  if (!SOURCE_ROOTS.some((root) => path.startsWith(root))) return false;
  if (path.startsWith("tests/") || path.startsWith("doc/")) return false;
  return SOURCE_EXTENSIONS.some((extension) => path.endsWith(extension));
};

/** Whether a referring path is inside the declared tests/doc corpus (DEC-01). */
const isImpactCorpusPath = (path: string): boolean => {
  if (skipPathSegment(path)) return false;
  if (path.startsWith("tests/")) return true;
  if (!path.startsWith("doc/")) return false;
  if (
    path.startsWith("doc/changes/") ||
    path.startsWith("doc/decisions/") ||
    path.startsWith("doc/inception/")
  ) {
    return false;
  }
  if (path.startsWith("doc/planning/")) return path.startsWith("doc/planning/oss-tooling/");
  return true;
};

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const comparePins = (left: ImpactUndeclaredPin, right: ImpactUndeclaredPin): number =>
  compareText(left.sourcePath, right.sourcePath) ||
  compareText(left.path, right.path) ||
  compareText(left.identifier, right.identifier);

/**
 * Evaluate the undeclared, unanswered pins of a change over injected facts
 * (DEC-01): existing declared source work paths are scanned; a pin whose
 * referring path is declared in work paths, proofs.tests, goal.docs or
 * answered in `work.impactAnswers` is cleared; the rest collapse to one pin
 * per source and referring file naming the lexicographically first identifier.
 */
export const evaluateImpactPins = (input: ImpactPinsInput): readonly ImpactUndeclaredPin[] => {
  const declared = new Set<string>();
  for (const entry of input.workPaths) declared.add(entry.path);
  for (const path of input.declaredPaths ?? []) declared.add(path);
  for (const answer of input.answers ?? []) declared.add(answer.path);

  const pins = new Map<string, ImpactUndeclaredPin>();
  const processed = new Set<string>();

  for (const entry of input.workPaths) {
    if (!isDeclaredSourcePath(entry.path)) continue;
    if (entry.edit === "add") continue;
    if (processed.has(entry.path)) continue;
    processed.add(entry.path);

    const text = input.facts.sourceText(entry.path);
    if (text === undefined) continue;
    const identifiers = sourceIdentifiersOf(entry.path, text);
    if (identifiers.length === 0) continue;
    const identifierSet = new Set(identifiers);

    for (const reference of input.facts.referencesOf(identifiers)) {
      if (!isImpactCorpusPath(reference.path)) continue;
      if (!identifierSet.has(reference.identifier)) continue;
      if (declared.has(reference.path)) continue;
      const key = `${entry.path}\u0000${reference.path}`;
      const current = pins.get(key);
      if (current === undefined || compareText(reference.identifier, current.identifier) < 0) {
        pins.set(key, {
          sourcePath: entry.path,
          path: reference.path,
          identifier: reference.identifier,
        });
      }
    }
  }

  return [...pins.values()].sort(comparePins);
};
