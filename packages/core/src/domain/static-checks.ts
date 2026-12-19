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

/** One token as a repository-relative file path, or undefined when absolute, redacted or not a file. */
const repositoryRelativePath = (raw: string): string | undefined => {
  let token = raw.trim();
  while (token.startsWith("./")) token = token.slice(2);
  if (token.length === 0 || token.startsWith("/") || token.startsWith("~")) return undefined;
  if (
    token.startsWith("-") ||
    token.includes("://") ||
    token.includes("<") ||
    token.includes(">")
  ) {
    return undefined;
  }
  if (/^[A-Za-z]:[\\/]/u.test(token)) return undefined;
  if (!FILE_EXTENSION.test(token)) return undefined;
  if (!REPOSITORY_RELATIVE_PATH.test(token)) return undefined;
  return token;
};

/** Extract one repository-relative failing file from one structured output line. */
const extractFromLine = (line: string): string | undefined => {
  // Biome lint and check diagnostics: `<path>:<line>:<column> <rule> ...`.
  const biomeLocated = /^(\S+):\d+:\d+\s/u.exec(line);
  if (biomeLocated?.[1] !== undefined) {
    const path = repositoryRelativePath(biomeLocated[1]);
    if (path !== undefined) return path;
  }
  // Biome format diagnostics: `<path> format ...`.
  const biomeFormat = /^(\S+)\s+format\b/u.exec(line);
  if (biomeFormat?.[1] !== undefined) {
    const path = repositoryRelativePath(biomeFormat[1]);
    if (path !== undefined) return path;
  }
  // depcruise diagnostics: `error <rule>: <path> → <path>` (or `warn`).
  const depcruise = /^\s*[✘✖x]?\s*(?:error|warn)\s+[^\s:]+:\s+(.*)$/u.exec(line);
  if (depcruise?.[1] !== undefined) {
    for (const candidate of depcruise[1].split(/\s+→\s+|\s+/u)) {
      const path = repositoryRelativePath(candidate);
      if (path !== undefined) return path;
    }
  }
  // new-code-naming and sibling checks: `FAIL <rule>: <path>:<line> ...`.
  const failLine = /^FAIL\s+[^:]+:\s+(\S+?):\d+(?::|\s)/u.exec(line);
  if (failLine?.[1] !== undefined) {
    const path = repositoryRelativePath(failLine[1]);
    if (path !== undefined) return path;
  }
  return undefined;
};

/**
 * Extract the first repository-relative failing file reported in one check's
 * output across the recorded Biome lint, Biome format, depcruise and
 * new-code-naming formats. Absolute and redacted paths are skipped; when no
 * file is reported, undefined is returned and no path is invented.
 */
export const extractFirstFailingFile = (output: string): string | undefined => {
  const plain = output.replace(ANSI_ESCAPE, "");
  for (const rawLine of plain.split(/\r?\n/u)) {
    const path = extractFromLine(rawLine);
    if (path !== undefined) return path;
  }
  return undefined;
};
