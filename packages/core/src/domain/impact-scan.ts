/**
 * The pure contract impact scan (GH-544 DEC-01, API-1).
 *
 * Derives only locally declared exported symbols and dotted contractual-code
 * literals of three or more lowercase segments from one declared source file,
 * then evaluates the reverse references a change would pin over injected
 * offline facts only. No filesystem, network, clock or ambient global is read
 * here; production injects the bounded corpus walk behind `ImpactFacts`.
 */
import type { ContractDocument, ContractImpactAnswer } from "#contracts";

/** One reference found in the tests/doc corpus linking a source identifier. */
export type ImpactReference = {
  readonly path: string;
  readonly identifier: string;
};

/** Bounded-corpus disclosure supplied by the production facts (GH-544 DEC-01). */
export type ImpactScanDiagnostics = {
  readonly scannedFiles: number;
  readonly truncated: boolean;
  readonly skippedOversize: readonly string[];
};

/** The injected offline facts the evaluator composes (DEC-01). */
export type ImpactFacts = {
  /** The text of a declared source path, or `undefined` when the path is absent. */
  readonly sourceText: (path: string) => string | undefined;
  /** The corpus paths whose whole-token text names one of the identifiers. */
  readonly referencesOf: (identifiers: readonly string[]) => readonly ImpactReference[];
  /**
   * Optional corpus-bound diagnostics read by lint and preflight (DEC-04),
   * derived lazily from the first lookup and skipped when nothing was scanned.
   */
  readonly diagnostics?: () => ImpactScanDiagnostics | undefined;
  /** The injectable corpus file cap used when rendering diagnostics (DEC-09). */
  readonly corpusFileCap?: number;
};

/** One undeclared, unanswered pin: a referring file, its source and linking identifier. */
export type ImpactUndeclaredPin = {
  readonly sourcePath: string;
  readonly path: string;
  readonly identifier: string;
};

/**
 * One explicit not-affected answer (DEC-02, `work.impactAnswers`), declared
 * once in the contract layer and aliased here under the domain name.
 */
export type { ContractImpactAnswer };
export type ImpactAnswer = ContractImpactAnswer;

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

const UBIQUITY_FILE_CUTOFF = 3;

const IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*$/u;

const CONTRACTUAL_CODE_PATTERN =
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*){2,}$/u;

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const addSymbol = (tokens: Set<string>, candidate: string): void => {
  const name = candidate.trim();
  if (name.length > 0 && name !== "default" && IDENTIFIER_PATTERN.test(name)) tokens.add(name);
};

const addContractualCode = (tokens: Set<string>, candidate: string): void => {
  if (CONTRACTUAL_CODE_PATTERN.test(candidate)) tokens.add(candidate);
};

type CodeScan = {
  /** Source text with comments, strings and regex literals masked as spaces. */
  readonly code: string;
  /** The raw string-literal values (single, double and template) in the source. */
  readonly stringLiterals: readonly string[];
};

const REGEX_PRECEDING_TOKENS = new Set([
  "",
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "=",
  "!",
  "&",
  "|",
  "?",
  "+",
  "-",
  "*",
  "%",
  "^",
  "~",
  "<",
  ">",
  "=>",
  "return",
  "case",
  "throw",
  "typeof",
  "instanceof",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "yield",
  "await",
  "else",
  "do",
]);

/** Mask one TypeScript/JavaScript source into code, string literals and comments. */
const scanCode = (text: string): CodeScan => {
  const code: string[] = [];
  const stringLiterals: string[] = [];
  const length = text.length;
  let index = 0;
  let lastToken = "";

  const readString = (
    start: number,
    quote: string,
  ): { readonly end: number; readonly value: string } => {
    let cursor = start + 1;
    let value = "";
    while (cursor < length) {
      const char = text[cursor] ?? "";
      if (char === "\\") {
        const escaped = text[cursor + 1];
        if (escaped === undefined) {
          cursor += 1;
          break;
        }
        if (escaped === "n") value += "\n";
        else if (escaped === "r") value += "\r";
        else if (escaped === "t") value += "\t";
        else value += escaped;
        cursor += 2;
        continue;
      }
      if (char === quote) return { end: cursor + 1, value };
      value += char;
      cursor += 1;
    }
    return { end: length, value };
  };

  const readRegex = (start: number): number => {
    let cursor = start + 1;
    let inClass = false;
    while (cursor < length) {
      const char = text[cursor] ?? "";
      if (char === "\\") {
        cursor += 2;
        continue;
      }
      if (char === "[") inClass = true;
      else if (char === "]") inClass = false;
      else if (char === "/" && !inClass) {
        cursor += 1;
        while (cursor < length && /[A-Za-z]/u.test(text[cursor] ?? "")) cursor += 1;
        return cursor;
      } else if (char === "\n") {
        return cursor;
      }
      cursor += 1;
    }
    return length;
  };

  while (index < length) {
    const char = text[index] ?? "";
    const next = text[index + 1];

    if (char === "/" && next === "/") {
      let end = index + 2;
      while (end < length && text[end] !== "\n") end += 1;
      code.push(" ".repeat(end - index));
      index = end;
      continue;
    }
    if (char === "/" && next === "*") {
      let end = index + 2;
      while (end < length && !(text[end] === "*" && text[end + 1] === "/")) end += 1;
      end = Math.min(length, end + 2);
      code.push(" ".repeat(end - index));
      index = end;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      const parsed = readString(index, char);
      stringLiterals.push(parsed.value);
      code.push(" ".repeat(parsed.end - index));
      lastToken = "value";
      index = parsed.end;
      continue;
    }
    if (char === "/" && REGEX_PRECEDING_TOKENS.has(lastToken)) {
      const end = readRegex(index);
      code.push(" ".repeat(end - index));
      lastToken = "value";
      index = end;
      continue;
    }
    if (/[A-Za-z_$]/u.test(char)) {
      let end = index + 1;
      while (end < length && /[A-Za-z0-9_$]/u.test(text[end] ?? "")) end += 1;
      const word = text.slice(index, end);
      code.push(word);
      lastToken = REGEX_PRECEDING_TOKENS.has(word) ? word : "identifier";
      index = end;
      continue;
    }
    if (/[0-9]/u.test(char)) {
      let end = index + 1;
      while (end < length && /[0-9A-Za-z._]/u.test(text[end] ?? "")) end += 1;
      code.push(text.slice(index, end));
      lastToken = "number";
      index = end;
      continue;
    }
    if (/\s/u.test(char)) {
      code.push(char);
      index += 1;
      continue;
    }
    const token = char === "=" && next === ">" ? "=>" : char;
    code.push(token);
    lastToken = token;
    index += token.length;
  }

  return { code: code.join(""), stringLiterals };
};

const extractExportedSymbols = (maskedCode: string, tokens: Set<string>): void => {
  const declarationPattern =
    /\bexport\s+(?:(?:declare|async|abstract)\s+)*(function(?:\s*\*)?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gu;
  for (const match of maskedCode.matchAll(declarationPattern)) {
    const name = match[2];
    if (name !== undefined) addSymbol(tokens, name);
  }

  const exportListPattern = /\bexport\s+(?:type\s+)?\{([^}]*)\}/gu;
  for (const match of maskedCode.matchAll(exportListPattern)) {
    const body = match[1];
    const start = match.index ?? 0;
    const rest = maskedCode.slice(start + match[0].length);
    if (/^\s*from\b/u.test(rest)) continue;
    if (body === undefined) continue;
    for (const rawItem of body.split(",")) {
      let item = rawItem.trim();
      if (item.length === 0) continue;
      if (item.startsWith("type ")) item = item.slice(5).trim();
      const parts = item.split(/\s+as\s+/u);
      const local = parts[0]?.trim() ?? "";
      const exported = (parts[1] ?? local).trim();
      if (exported.length > 0) addSymbol(tokens, exported);
    }
  }
};

const extractCodeIdentifiers = (text: string, tokens: Set<string>): void => {
  const { code, stringLiterals } = scanCode(text);
  extractExportedSymbols(code, tokens);
  for (const literal of stringLiterals) addContractualCode(tokens, literal);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const extractJsonContractCodes = (text: string, tokens: Set<string>): void => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return;
  }
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      addContractualCode(tokens, value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (isRecord(value)) {
      for (const item of Object.values(value)) walk(item);
    }
  };
  walk(parsed);
};

const findMappingColon = (content: string): number => {
  let inSingle = false;
  let inDouble = false;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index] ?? "";
    if (char === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (char === '"' && !inSingle && content[index - 1] !== "\\") {
      inDouble = !inDouble;
      continue;
    }
    if (char === ":" && !inSingle && !inDouble) {
      const next = content[index + 1];
      if (next === undefined || /\s/u.test(next)) return index;
    }
  }
  return -1;
};

const yamlScalarOf = (raw: string): string | undefined => {
  const value = raw.trim();
  if (value.length === 0) return undefined;
  if (value.startsWith('"')) {
    const end = value.indexOf('"', 1);
    if (end > 0) return value.slice(1, end).replace(/\\"/gu, '"').replace(/\\\\/gu, "\\");
    return value.slice(1);
  }
  if (value.startsWith("'")) {
    const end = value.indexOf("'", 1);
    if (end > 0) return value.slice(1, end).replace(/''/gu, "'");
    return value.slice(1);
  }
  const comment = value.search(/\s+#/u);
  return (comment === -1 ? value : value.slice(0, comment)).trim();
};

const extractYamlContractCodes = (text: string, tokens: Set<string>): void => {
  for (const rawLine of text.split(/\r?\n/u)) {
    let content = rawLine.trim();
    if (content.length === 0 || content.startsWith("#")) continue;
    if (content === "---" || content === "...") continue;
    if (content.startsWith("-")) {
      content = content.slice(1).trim();
      if (content.length === 0) continue;
    }
    const colon = findMappingColon(content);
    const rawScalar = colon === -1 ? content : content.slice(colon + 1);
    const scalar = yamlScalarOf(rawScalar);
    if (scalar !== undefined) addContractualCode(tokens, scalar);
  }
};

const extractMarkdownContractCodes = (text: string, tokens: Set<string>): void => {
  const withoutFences = text.replace(
    /^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$/gmu,
    " ",
  );
  for (const match of withoutFences.matchAll(/`([^`\n]+)`/gu)) {
    const content = match[1];
    if (content !== undefined) addContractualCode(tokens, content.trim());
  }
};

/**
 * Derive the distinct, sorted identifiers of one declared source file from its
 * path and text (DEC-01): locally declared exported symbols from code files and
 * dotted contractual-code literals of three or more lowercase segments from
 * code string literals, JSON/YAML scalar values and backticked markdown outside
 * fences. Local names, comments, prose, arbitrary quoted strings, JSON/YAML
 * keys and re-export barrel lists are never identifiers.
 */
export const sourceIdentifiersOf = (path: string, text: string): readonly string[] => {
  const tokens = new Set<string>();
  if (path.endsWith(".md")) {
    extractMarkdownContractCodes(text, tokens);
  } else if (path.endsWith(".json")) {
    extractJsonContractCodes(text, tokens);
  } else if (path.endsWith(".yaml") || path.endsWith(".yml")) {
    extractYamlContractCodes(text, tokens);
  } else if (
    path.endsWith(".ts") ||
    path.endsWith(".tsx") ||
    path.endsWith(".js") ||
    path.endsWith(".mjs") ||
    path.endsWith(".cjs")
  ) {
    extractCodeIdentifiers(text, tokens);
  }
  return [...tokens].sort(compareText);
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

const comparePins = (left: ImpactUndeclaredPin, right: ImpactUndeclaredPin): number =>
  compareText(left.sourcePath, right.sourcePath) ||
  compareText(left.path, right.path) ||
  compareText(left.identifier, right.identifier);

/** The one shared input assembly from a contract document (DEC-09). */
export const impactInputOf = (document: ContractDocument): Omit<ImpactPinsInput, "facts"> => {
  const workPaths = document.work.phases.flatMap((phase) => [
    ...phase.paths.map((entry) => ({ path: entry.path, edit: entry.edit })),
    ...phase.steps.flatMap((step) =>
      (step.paths ?? []).map((entry) => ({ path: entry.path, edit: entry.edit })),
    ),
  ]);
  const declaredPaths = [
    ...document.proofs.tests.map((test) => test.path),
    ...(document.goal.docs === "none" ? [] : document.goal.docs),
  ];
  return {
    workPaths,
    declaredPaths,
    answers: document.work.impactAnswers ?? [],
  };
};

/** The one shared detail sentence naming source, referring file and identifier (DEC-09). */
export const impactPinDetail = (pin: ImpactUndeclaredPin): string =>
  `the declared source path ${pin.sourcePath} is referenced by ${pin.path} through identifier ${pin.identifier}`;

/** The one shared corpus-bounds detail sentence using the injectable file cap (DEC-09). */
export const impactBoundsDetail = (
  diagnostics: ImpactScanDiagnostics,
  corpusFileCap: number | undefined = 5000,
): string => {
  const bounds: string[] = [];
  if (diagnostics.truncated) {
    bounds.push(
      `the impact corpus walk reached the ${String(corpusFileCap)}-file cap and was truncated`,
    );
  }
  if (diagnostics.skippedOversize.length > 0) {
    bounds.push(`oversized corpus files were skipped: ${diagnostics.skippedOversize.join(", ")}`);
  }
  return bounds.join("; ");
};

/**
 * Evaluate the undeclared, unanswered pins of a change over injected facts
 * (DEC-01): existing declared source work paths are scanned; identifiers
 * matching more than three corpus files are suppressed before declaration
 * clearing; a pin whose referring path is declared in work paths, proofs.tests,
 * goal.docs or answered in `work.impactAnswers` is cleared; the rest collapse
 * to one pin per source and referring file naming the lexicographically first
 * identifier.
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

    const references = input.facts
      .referencesOf(identifiers)
      .filter(
        (reference) =>
          identifierSet.has(reference.identifier) && isImpactCorpusPath(reference.path),
      );
    const filesByIdentifier = new Map<string, Set<string>>();
    for (const reference of references) {
      let files = filesByIdentifier.get(reference.identifier);
      if (files === undefined) {
        files = new Set<string>();
        filesByIdentifier.set(reference.identifier, files);
      }
      files.add(reference.path);
    }

    for (const reference of references) {
      const matchingFiles = filesByIdentifier.get(reference.identifier)?.size ?? 0;
      if (matchingFiles > UBIQUITY_FILE_CUTOFF) continue;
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
