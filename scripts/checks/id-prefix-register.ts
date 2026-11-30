/**
 * GH-441 — the identifier lint (F-2, F-3, AC-F2-1..AC-F2-5, AC-F3-1..AC-F3-3).
 *
 * A repository invariant in the same family as its siblings: offline,
 * read-only, deterministic, no clock, no ambient configuration, non-zero on
 * any finding, one `OK id-prefix-register:` line on success.
 *
 * It parses no YAML itself. Every register fact arrives through the single
 * loader at `scripts/checks/id-prefix/register-loader.ts` (DEC-6, DEC-16):
 * no rule, baseline, abbreviation, admitted set, width, scope value, exemption
 * token or scan root is a constant here.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  exemptionForToken,
  loadRegister,
  prefixOf,
  REGISTER_PATH,
  type Register,
  RegisterError,
  type Row,
} from "./id-prefix/register-loader";

export type RuleId = "R5" | "R11" | "grammar" | "scan";

export type Finding = {
  readonly ruleId: RuleId;
  readonly token: string;
  readonly location: string;
  readonly message: string;
};

export type CheckResult = {
  readonly findings: readonly Finding[];
  readonly register: Register;
};

export type CheckOptions = {
  readonly root?: string;
  readonly registerPath?: string;
};

type TokenAnalysis =
  | { readonly status: "exempt"; readonly kind: string }
  | { readonly status: "accounted"; readonly kind: "grandfathered" }
  | { readonly status: "valid"; readonly prefix: string }
  | { readonly status: "citation"; readonly prefix: string }
  | { readonly status: "finding"; readonly ruleId: "grammar" | "scan"; readonly message: string };

const NUMERIC_SEGMENT = /^[0-9]+$/;
const WORD_SEGMENT = /^[A-Z][A-Z0-9_]*$/;
const PREFIX_LETTERS = /^[A-Z]+$/;
const LINE_REFERENCE = /^L[0-9]+-L?[0-9]+$/;
const MINIMUM_TOKEN = /^[A-Za-z0-9_]+$/;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const lineOfPrefix = (text: string, prefix: string): number => {
  const needle = new RegExp(`^\\s*-?\\s*prefix:\\s*["']?${escapeRegExp(prefix)}["']?\\s*$`);
  const lines = text.split("\n");
  const index = lines.findIndex((line) => needle.test(line));
  return index < 0 ? 1 : index + 1;
};

const segmentDefect = (
  row: Row,
  segments: readonly string[],
  register: Register,
): string | undefined => {
  const grammar = register.rules.grammar;
  for (const [index, segment] of segments.entries()) {
    if (segment.length === 0) return "has an empty segment (extra separator)";
    const numeric = NUMERIC_SEGMENT.test(segment);
    if (!MINIMUM_TOKEN.test(segment)) {
      return `segment "${segment}" is not uppercase alphanumeric or underscore`;
    }
    if (numeric) continue;
    if (/[a-z]/.test(segment)) {
      return `segment "${segment}" is lowercase; catalog segments are uppercase`;
    }
    if (!WORD_SEGMENT.test(segment)) {
      return `segment "${segment}" is neither a number nor a word`;
    }
    if (row.codeNative) continue;
    const final = index === segments.length - 1;
    if (final && segments.length === 1 && row.bodyStyle === "numeric") {
      // A bodyless scope citation: a numeric row's single word segment names a
      // scope, not an item body (DEC-19). It is not checked as an item.
      continue;
    }
    const minimum =
      final || row.allowance === undefined
        ? grammar.segmentWordMinLength
        : Math.min(grammar.segmentWordMinLength, row.allowance.scopeSegmentMinLength);
    if (segment.length < minimum) {
      return `segment "${segment}" is shorter than the ${minimum}-character minimum`;
    }
    if (segment.length > grammar.segmentWordMaxLength) {
      return `segment "${segment}" exceeds the ${grammar.segmentWordMaxLength}-character maximum`;
    }
  }
  return undefined;
};

export const analyzeToken = (register: Register, token: string): TokenAnalysis => {
  const separator = register.rules.grammar.separator;
  const exemption = exemptionForToken(register, token);
  if (exemption !== undefined) return { status: "exempt", kind: exemption.kind };

  const prefix = prefixOf(token, separator);
  if (register.grandfatherByPrefix.has(prefix)) {
    return { status: "accounted", kind: "grandfathered" };
  }

  const row = register.rowByPrefix.get(prefix);
  if (!PREFIX_LETTERS.test(prefix)) {
    return {
      status: "finding",
      ruleId: "grammar",
      message: `prefix "${prefix}" must be uppercase letters (the first hyphen separates the prefix)`,
    };
  }
  const grammar = register.rules.grammar;
  if (prefix.length > grammar.prefixMaxLength) {
    return {
      status: "finding",
      ruleId: "grammar",
      message: `prefix "${prefix}" is longer than the ${grammar.prefixMaxLength}-character maximum`,
    };
  }
  if (prefix.length < register.rules.r5.minLength && row?.status !== "live-only") {
    return {
      status: "finding",
      ruleId: "grammar",
      message: `prefix "${prefix}" is shorter than the ${register.rules.r5.minLength}-character minimum`,
    };
  }

  if (row === undefined) {
    return {
      status: "finding",
      ruleId: "scan",
      message: `prefix "${prefix}" is not registered, grandfathered or exempt`,
    };
  }

  const segments = token.slice(prefix.length + separator.length).split(separator);
  const defect = segmentDefect(row, segments, register);
  if (defect !== undefined) {
    return {
      status: "finding",
      ruleId: "grammar",
      message: `identifier "${token}" ${defect} (prefix "${prefix}")`,
    };
  }

  const last = segments[segments.length - 1] as string;
  if (row.bodyStyle === "slug") {
    return { status: "valid", prefix };
  }
  if (NUMERIC_SEGMENT.test(last)) {
    const accepted = row.widths?.accepted ?? [];
    if (!accepted.includes(last.length)) {
      return {
        status: "finding",
        ruleId: "grammar",
        message: `identifier "${token}" uses width ${last.length}; prefix "${prefix}" accepts [${accepted.join(", ")}]`,
      };
    }
    return { status: "valid", prefix };
  }
  if (segments.length === 1) return { status: "citation", prefix };
  return { status: "valid", prefix };
};

export const isFullIdentifier = (register: Register, token: string): boolean =>
  analyzeToken(register, token).status === "valid";

const hammingDistance = (left: string, right: string): number => {
  let distance = 0;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) distance += 1;
  }
  return distance;
};

const checkR5 = (register: Register, text: string, registerPath: string): Finding[] => {
  const findings: Finding[] = [];
  const rows = register.rows;
  const baseline = register.baseline;
  for (let left = 0; left < rows.length; left += 1) {
    for (let right = left + 1; right < rows.length; right += 1) {
      const a = rows[left] as Row;
      const b = rows[right] as Row;
      const admitted = baseline.has(a.prefix) && baseline.has(b.prefix);
      if (admitted) continue;
      const strictPrefix = a.prefix.startsWith(b.prefix) || b.prefix.startsWith(a.prefix);
      const hamming =
        a.prefix.length === b.prefix.length && hammingDistance(a.prefix, b.prefix) === 1;
      if (!strictPrefix && !hamming) continue;
      const offender = baseline.has(a.prefix) ? b : a;
      const collided = offender === a ? b : a;
      const condition = strictPrefix ? "strict prefix" : "Hamming distance 1 at equal length";
      findings.push({
        ruleId: "R5",
        token: offender.prefix,
        location: `${registerPath}:${lineOfPrefix(text, offender.prefix)}`,
        message: `prefix "${offender.prefix}" collides with registered "${collided.prefix}" (${condition}); a pair is admitted only when both prefixes are in r5.baseline`,
      });
    }
  }
  for (const row of rows) {
    if (row.prefix.length >= register.rules.r5.minLength) continue;
    if (row.status === "live-only") continue;
    findings.push({
      ruleId: "R5",
      token: row.prefix,
      location: `${registerPath}:${lineOfPrefix(text, row.prefix)}`,
      message: `prefix "${row.prefix}" is shorter than the ${register.rules.r5.minLength}-character minimum and is not marked live-only`,
    });
  }
  return findings.sort(
    (a, b) => a.token.localeCompare(b.token) || a.message.localeCompare(b.message),
  );
};

const checkR11 = (register: Register, text: string, registerPath: string): Finding[] => {
  const findings: Finding[] = [];
  for (const abbreviation of register.rules.r11.abbreviations) {
    const row = register.rowByPrefix.get(abbreviation.value);
    if (row === undefined) continue;
    if (abbreviation.admitted.includes(row.prefix)) continue;
    findings.push({
      ruleId: "R11",
      token: row.prefix,
      location: `${registerPath}:${lineOfPrefix(text, row.prefix)}`,
      message: `prefix "${row.prefix}" collides with well-known abbreviation "${abbreviation.value}" (${abbreviation.meaning}) and is not in its admitted set`,
    });
  }
  return findings.sort((a, b) => a.token.localeCompare(b.token));
};

const stripLocations = (text: string, skip: readonly string[]): string => {
  let stripped = text;
  if (skip.includes("url")) {
    stripped = stripped.replace(/https?:\/\/[^\s)]+/g, " ");
  }
  if (skip.includes("file-path")) {
    stripped = stripped.replace(
      /\b[\w./-]+\.(?:md|markdown|ya?ml|json|jsonl|ts|tsx|js|jsx|sh|yml|toml|py)\b/g,
      " ",
    );
  }
  return stripped;
};

type CorpusToken = { readonly token: string; readonly line: number };

const extractTokens = (register: Register, text: string): CorpusToken[] => {
  const skip = register.rules.extract.skip;
  const clean = stripLocations(text, skip);
  const pattern = new RegExp(register.rules.extract.pattern, "g");
  const tokens: CorpusToken[] = [];
  clean.split("\n").forEach((line, index) => {
    pattern.lastIndex = 0;
    for (const match of line.matchAll(pattern)) {
      const token = match[0];
      if (skip.includes("line-reference") && LINE_REFERENCE.test(token)) continue;
      tokens.push({ token, line: index + 1 });
    }
  });
  return tokens;
};

const globToRegExp = (pattern: string): RegExp => {
  const escaped = pattern
    .split("**")
    .map((part) => part.split("*").map(escapeRegExp).join("[^/]*"))
    .join(".*");
  return new RegExp(`^${escaped}$`);
};

const isExcluded = (register: Register, path: string): boolean =>
  register.rules.scan.exclude.some((exclusion) => globToRegExp(exclusion.path).test(path));

const checkCorpus = (root: string, register: Register): Finding[] => {
  const findings: Finding[] = [];
  const scan = register.rules.scan;
  const declared = [...scan.registers, ...scan.documents, ...scan.contracts];
  const seen = new Set<string>();
  for (const path of declared) {
    if (seen.has(path)) continue;
    seen.add(path);
    if (isExcluded(register, path)) continue;
    let text: string;
    try {
      text = readFileSync(join(root, path), "utf8");
    } catch {
      findings.push({
        ruleId: "scan",
        token: path,
        location: path,
        message: `declared scan document "${path}" is missing or unreadable`,
      });
      continue;
    }
    for (const entry of extractTokens(register, text)) {
      const analysis = analyzeToken(register, entry.token);
      if (analysis.status === "finding") {
        findings.push({
          ruleId: analysis.ruleId,
          token: entry.token,
          location: `${path}:${entry.line}`,
          message: analysis.message,
        });
      }
    }
  }
  return findings.sort(
    (a, b) => a.location.localeCompare(b.location) || a.token.localeCompare(b.token),
  );
};

export const runCheck = (options: CheckOptions = {}): CheckResult => {
  const root = options.root ?? process.cwd();
  const registerPath = options.registerPath ?? REGISTER_PATH;
  const register = loadRegister({ root, registerPath });
  const text = readFileSync(join(root, registerPath), "utf8");
  const findings = [
    ...checkR5(register, text, registerPath),
    ...checkR11(register, text, registerPath),
    ...checkCorpus(root, register),
  ];
  return { findings, register };
};

export const formatFinding = (finding: Finding): string =>
  `${finding.ruleId}\t${finding.token}\t${finding.location}\t${finding.message}`;

const main = (): void => {
  try {
    const result = runCheck();
    if (result.findings.length > 0) {
      for (const finding of result.findings) {
        console.error(`FAIL id-prefix-register: ${formatFinding(finding)}`);
      }
      process.exit(1);
    }
    const { register } = result;
    console.log(
      `OK id-prefix-register: ${register.rows.length} rows, ${register.grandfathered.length} grandfathered, ${register.exemptions.length} exemptions, 0 findings`,
    );
  } catch (error) {
    const detail = error instanceof RegisterError ? error.message : String(error);
    console.error(`FAIL id-prefix-register: ${detail}`);
    process.exit(1);
  }
};

if (import.meta.main) {
  main();
}
