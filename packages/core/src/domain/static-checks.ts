/**
 * The delivery static-check resolution and failing-file extraction (GH-581;
 * API-1, API-4).
 *
 * Pure by construction: the contract citation or the default four identifiers
 * resolve to the closed `GATE_STEP_TABLE` argv vectors, and the extraction
 * helper reads only the supplied output text. No clock, environment, process
 * or filesystem read happens here.
 */
import {
  type ContractDocument,
  type ContractFailure,
  DELIVERY_STATIC_CHECK_IDS,
  type DeliveryStaticCheckId,
  GATE_STEP_TABLE,
} from "#contracts";

/** One resolved static check: its citable identifier and closed argv vector. */
export type StaticCheckResolution = {
  readonly id: DeliveryStaticCheckId;
  readonly argv: readonly string[];
};

/** The typed result of validating a `work.staticChecks` value. */
export type StaticCheckCitationsParse =
  | { readonly ok: true; readonly ids: readonly DeliveryStaticCheckId[] }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] };

const staticCheckInvalid = (field: string, detail: string): ContractFailure => ({
  code: "change.schema.invalid",
  field,
  detail,
});

const isCitableStaticCheck = (value: string): value is DeliveryStaticCheckId =>
  (DELIVERY_STATIC_CHECK_IDS as readonly string[]).includes(value);

/**
 * Validate one `work.staticChecks` citation list: a non-empty unique list drawn
 * only from the four cheap static check identifiers. Every violation names
 * `work.staticChecks` or `work.staticChecks[i]`.
 */
export const parseStaticCheckCitations = (
  value: unknown,
  field = "work.staticChecks",
): StaticCheckCitationsParse => {
  if (!Array.isArray(value)) {
    return { ok: false, failures: [staticCheckInvalid(field, "expected a list")] };
  }
  if (value.length === 0) {
    return {
      ok: false,
      failures: [staticCheckInvalid(field, "expected at least 1 item(s)")],
    };
  }
  const failures: ContractFailure[] = [];
  const ids: DeliveryStaticCheckId[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of value.entries()) {
    const itemField = `${field}[${String(index)}]`;
    if (typeof entry !== "string") {
      failures.push(staticCheckInvalid(itemField, "expected a string"));
      continue;
    }
    if (!isCitableStaticCheck(entry)) {
      failures.push(
        staticCheckInvalid(itemField, `expected one of ${DELIVERY_STATIC_CHECK_IDS.join(", ")}`),
      );
      continue;
    }
    if (seen.has(entry)) {
      failures.push(staticCheckInvalid(itemField, `the static check ${entry} is cited twice`));
      continue;
    }
    seen.add(entry);
    ids.push(entry);
  }
  if (failures.length > 0) return { ok: false, failures };
  return { ok: true, ids };
};

/**
 * Resolve the ordered static-check plan for one contract: the cited
 * `work.staticChecks` subset, or the default four identifiers when absent. Each
 * entry carries the tool-origin `GATE_STEP_TABLE` argv vector, outside the
 * authored-command policy.
 */
export const resolveStaticChecks = (
  document: ContractDocument,
): readonly StaticCheckResolution[] => {
  const identifiers = document.work.staticChecks ?? DELIVERY_STATIC_CHECK_IDS;
  return identifiers.map((id) => ({ id, argv: GATE_STEP_TABLE[id].argv }));
};

const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9;]*m`, "gu");
const FILE_EXTENSION = /\.[A-Za-z0-9]+$/u;
const REPOSITORY_RELATIVE_PATH = /^[A-Za-z0-9._@+-]+(?:\/[A-Za-z0-9._@+-]+)*$/u;
const BIOME_LOCATED_HEADER = /^(\S+):\d+:\d+\s+\S/u;
const BIOME_FORMAT_HEADER = /^(\S+)\s+format(?:\s|$)/u;
const BIOME_SEVERITY = /^\s*([×✖xX!i])\s+/u;
const BIOME_SUMMARY_LINE =
  /^\s*(?:ELIFECYCLE|Checked \d+ files|Found \d+|Diagnostics not shown|The number of diagnostics|(?:lint|format|assist|organizeImports) ━)/u;
const DEPCRUISE_ERROR = /^\s*[✘✖x]?\s*error\s+([^\s:]+):\s+(.*)$/u;
const FAIL_LINE = /^FAIL\s+[^:]+:\s*(.*)$/u;

/** One token as a repository-relative file path, or undefined when absolute, redacted or not a file. */
const repositoryRelativePath = (raw: string): string | undefined => {
  let trimmed = raw.trim();
  while (trimmed.startsWith("./")) trimmed = trimmed.slice(2);
  if (trimmed.length === 0 || trimmed.startsWith("/") || trimmed.startsWith("~")) return undefined;
  if (
    trimmed.startsWith("-") ||
    trimmed.includes("://") ||
    trimmed.includes("<") ||
    trimmed.includes(">")
  ) {
    return undefined;
  }
  if (/^[A-Za-z]:[\\/]/u.test(trimmed)) return undefined;
  if (!FILE_EXTENSION.test(trimmed)) return undefined;
  if (!REPOSITORY_RELATIVE_PATH.test(trimmed)) return undefined;
  if (trimmed.split("/").some((segment) => segment === ".." || segment === ".")) return undefined;
  return trimmed;
};

const stripAnsi = (text: string): string => text.replace(ANSI_ESCAPE, "");

/** A Biome diagnostic header's path token, when the line is a diagnostic header. */
const biomeHeaderToken = (line: string): string | undefined => {
  const located = BIOME_LOCATED_HEADER.exec(line);
  if (located?.[1] !== undefined) return located[1];
  const format = BIOME_FORMAT_HEADER.exec(line);
  if (format?.[1] !== undefined) return format[1];
  return undefined;
};

/** The severity the first Biome marker line carries (`×` error, `!` warning, `i` info). */
const biomeSeverityOf = (line: string): "error" | "warning" | "info" | undefined => {
  const marker = BIOME_SEVERITY.exec(line)?.[1];
  if (marker === undefined) return undefined;
  if (marker === "×" || marker === "✖" || marker === "x" || marker === "X") return "error";
  if (marker === "!") return "warning";
  return "info";
};

const isOutputBoundary = (line: string): boolean =>
  biomeHeaderToken(line) !== undefined ||
  DEPCRUISE_ERROR.test(line) ||
  FAIL_LINE.test(line) ||
  BIOME_SUMMARY_LINE.test(line);

const diagnosticBlockEnd = (lines: readonly string[], start: number): number => {
  for (let index = start + 1; index < lines.length; index += 1) {
    if (isOutputBoundary(lines[index] ?? "")) return index;
  }
  return lines.length;
};

const firstNonEmptyIndex = (
  lines: readonly string[],
  start: number,
  end: number,
): number | undefined => {
  for (let index = start; index < end; index += 1) {
    if ((lines[index] ?? "").trim().length > 0) return index;
  }
  return undefined;
};

/** Extract a repository-relative path from a FAIL message token list. */
const pathFromFailMessage = (message: string): string | undefined => {
  for (const rawPart of message.split(/\s+/u)) {
    const part = rawPart.replace(/^[("']+/u, "").replace(/[)"',.;:]+$/u, "");
    if (part.length === 0) continue;
    const colon = part.indexOf(":");
    const candidate = colon === -1 ? part : part.slice(0, colon);
    const path = repositoryRelativePath(candidate);
    if (path !== undefined) return path;
  }
  return undefined;
};

/** One identified failing diagnostic with the block that carries its error. */
type FailingDiagnostic = { readonly file: string; readonly block: string };

/**
 * Find the first error diagnostic in one check's ANSI-stripped output lines.
 * Biome blocks pair each header with their severity marker, so warnings and
 * infos are skipped; depcruise errors and `FAIL <rule>: ...` lines are read in
 * their recorded shapes.
 */
const findFirstFailingDiagnostic = (lines: readonly string[]): FailingDiagnostic | undefined => {
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const headerToken = biomeHeaderToken(line);
    if (headerToken !== undefined) {
      const end = diagnosticBlockEnd(lines, index);
      const severityIndex = firstNonEmptyIndex(lines, index + 1, end);
      const severity =
        severityIndex === undefined ? undefined : biomeSeverityOf(lines[severityIndex] ?? "");
      const path = repositoryRelativePath(headerToken);
      if (severity === "error" && path !== undefined) {
        return { file: path, block: lines.slice(index, end).join("\n").trimEnd() };
      }
      index = end;
      continue;
    }
    // depcruise diagnostics: `error <rule>: <path> → <path>`.
    const depcruise = DEPCRUISE_ERROR.exec(line);
    if (depcruise?.[2] !== undefined) {
      for (const candidate of depcruise[2].split(/\s+→\s+|\s+/u)) {
        const path = repositoryRelativePath(candidate);
        if (path !== undefined) return { file: path, block: line.trim() };
      }
    }
    // workspace-entrypoints, new-code-naming and sibling checks:
    // `FAIL <rule>: <path>:<line> ...` or `FAIL <rule>: <path>: <detail>`.
    const failMessage = FAIL_LINE.exec(line)?.[1];
    if (failMessage !== undefined) {
      const path = pathFromFailMessage(failMessage);
      if (path !== undefined) return { file: path, block: line.trim() };
    }
    index += 1;
  }
  return undefined;
};

const boundExcerpt = (block: string, maxChars: number): string => {
  const limit = Math.trunc(maxChars);
  if (limit <= 0) return "";
  if (block.length <= limit) return block;
  const kept: string[] = [];
  let length = 0;
  for (const line of block.split("\n")) {
    const addition = (kept.length === 0 ? 0 : 1) + line.length;
    if (length + addition > limit) break;
    kept.push(line);
    length += addition;
  }
  return kept.length > 0 ? kept.join("\n") : block.slice(0, limit);
};

/**
 * Extract the first repository-relative failing file reported in one check's
 * output across the recorded Biome lint, Biome format, depcruise and
 * new-code-naming formats. Biome diagnostics are paired with their severity
 * marker so only error diagnostics count; warnings and infos are skipped.
 * Absolute, parent-relative and redacted paths are skipped; when no failing
 * file is reported, undefined is returned and no path is invented.
 */
export const extractFirstFailingFile = (output: string): string | undefined =>
  findFirstFailingDiagnostic(stripAnsi(output).split(/\r?\n/u))?.file;

/**
 * The failing diagnostic's own block (header, severity line and detail),
 * bounded to `maxChars` from its start, for the refusal output tail. Returns
 * undefined when no error diagnostic is reported so callers may fall back to
 * the generic output tail.
 */
export const failingDiagnosticExcerpt = (output: string, maxChars: number): string | undefined => {
  const diagnostic = findFirstFailingDiagnostic(stripAnsi(output).split(/\r?\n/u));
  return diagnostic === undefined ? undefined : boundExcerpt(diagnostic.block, maxChars);
};
