/**
 * GH-441 — the single identifier-register loader (DEC-6, DEC-16, F-7).
 *
 * One parse and one derive seam for the identifier check now and for T1/T2
 * later. It reads the register with the repository's pinned `yaml` parser,
 * validates the schema major, rejects duplicate keys, and derives row facts by
 * prefix. It never falls back, guesses or passes vacuously: an unreadable,
 * malformed or unknown-major register fails with a typed diagnostic.
 *
 * The module lives in `scripts/checks/id-prefix/` on purpose: the non-recursive
 * `ci-topology.ts` readdir over `scripts/checks/*.ts` skips a subdirectory, so
 * this loader needs no aggregate/CI line of its own and `ci-topology.ts` needs
 * no edit (DEC-16). It is a module the check (and T1/T2) import, not a check.
 *
 * Offline, read-only and deterministic: no network, no clock, no writes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export const REGISTER_PATH = "doc/planning/concepts/id-prefix-register.yaml";
export const REGISTER_SCHEMA_VERSION = "id-prefix-register.v1";
export const REGISTER_SCHEMA_MAJOR = "v1";

export type RegisterErrorCode =
  | "register.unreadable"
  | "register.parse"
  | "register.schema-major"
  | "register.invalid"
  | "register.not-allocatable";

export class RegisterError extends Error {
  readonly code: RegisterErrorCode;

  constructor(code: RegisterErrorCode, message: string) {
    super(message);
    this.name = "RegisterError";
    this.code = code;
  }
}

export type Home = { readonly scope: string; readonly allocator: string };

export type Form = {
  readonly pattern: string;
  readonly width: number;
  readonly scoped: boolean;
  readonly allocator: string;
};

export type RowWidths = {
  readonly allocation: number;
  readonly accepted: readonly number[];
};

export type Allowance = { readonly scopeSegmentMinLength: number };

export type Row = {
  readonly kind: "row";
  readonly prefix: string;
  readonly identifies: string;
  readonly homes: readonly Home[];
  readonly bodyStyle: "slug" | "numeric";
  readonly widths?: RowWidths;
  readonly width?: "not-applicable";
  readonly scoped: boolean;
  readonly forms: readonly Form[];
  readonly status: string;
  readonly evidence: readonly string[];
  readonly notes?: string;
  readonly allowance?: Allowance;
  readonly codeNative: boolean;
  readonly allocatable: boolean;
};

export type GrandfatherKind = "grandfathered";

export type Grandfather = {
  readonly kind: GrandfatherKind;
  readonly prefix: string;
  readonly observedHomes: readonly Home[];
  readonly observedBodyStyle: "slug" | "numeric";
  readonly observedWidths: { readonly accepted: readonly number[] };
  readonly semantics: "none-recorded";
  readonly evidence: string;
  readonly liveExamples: readonly string[];
  readonly reason: string;
  readonly allocatable: false;
};

export type Exemption = {
  readonly kind: string;
  readonly value?: string;
  readonly pattern?: string;
  readonly prefix?: string;
  readonly prefixPattern?: string;
  readonly reason: string;
};

export type GrammarRules = {
  readonly prefixMinLength: number;
  readonly prefixMaxLength: number;
  readonly segmentWordMinLength: number;
  readonly segmentWordMaxLength: number;
  readonly segmentPattern: string;
  readonly numericPattern: string;
  readonly separator: string;
  readonly casePolicy: string;
};

export type R5Rules = {
  readonly minLength: number;
  readonly conditions: readonly string[];
  readonly baseline: readonly string[];
  readonly baselineReason: string;
  readonly admission: string;
};

export type Abbreviation = {
  readonly value: string;
  readonly meaning: string;
  readonly admitted: readonly string[];
  readonly reason: string;
};

export type ScopeCitationRules = {
  readonly bodyless: string;
  readonly definition: string;
};

export type ScanExclusion = { readonly path: string; readonly reason: string };

export type ScanRules = {
  readonly registers: readonly string[];
  readonly documents: readonly string[];
  readonly contracts: readonly string[];
  readonly exclude: readonly ScanExclusion[];
};

export type ExtractRules = {
  readonly pattern: string;
  readonly prefixSplit: string;
  readonly read: readonly string[];
  readonly skip: readonly string[];
};

export type Inventory = {
  readonly method: string;
  readonly corpus: string;
  readonly census: readonly string[];
  readonly unaccounted: number;
  readonly proseTokensExcluded: readonly string[];
};

export type Rules = {
  readonly grammar: GrammarRules;
  readonly r5: R5Rules;
  readonly r11: { readonly abbreviations: readonly Abbreviation[] };
  readonly r12: { readonly scoped: boolean; readonly citation: string };
  readonly scopeCitation: ScopeCitationRules;
  readonly exemptions: readonly Exemption[];
  readonly scan: ScanRules;
  readonly extract: ExtractRules;
};

export type Register = {
  readonly schemaVersion: string;
  readonly artifact: string;
  readonly rules: Rules;
  readonly rows: readonly Row[];
  readonly grandfathered: readonly Grandfather[];
  readonly exemptions: readonly Exemption[];
  readonly inventory?: Inventory;
  readonly rowByPrefix: ReadonlyMap<string, Row>;
  readonly grandfatherByPrefix: ReadonlyMap<string, Grandfather>;
  readonly baseline: ReadonlySet<string>;
};

export type LoadOptions = {
  readonly root?: string;
  readonly registerPath?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fail = (file: string, field: string, message: string): never => {
  throw new RegisterError("register.invalid", `${file}: ${field}: ${message}`);
};

const requireRecord = (file: string, field: string, value: unknown): Record<string, unknown> => {
  if (!isRecord(value)) return fail(file, field, "must be a mapping");
  return value;
};

const requireString = (file: string, field: string, value: unknown): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    return fail(file, field, "must be a non-empty string");
  }
  return value;
};

const requireBoolean = (file: string, field: string, value: unknown): boolean => {
  if (typeof value !== "boolean") return fail(file, field, "must be a boolean");
  return value;
};

const requirePositiveInteger = (file: string, field: string, value: unknown): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    return fail(file, field, "must be a positive integer");
  }
  return value;
};

const requireArray = (file: string, field: string, value: unknown): unknown[] => {
  if (!Array.isArray(value)) return fail(file, field, "must be a list");
  return value;
};

const requireStringArray = (file: string, field: string, value: unknown): string[] =>
  requireArray(file, field, value).map((entry, index) =>
    requireString(file, `${field}[${index}]`, entry),
  );

const optionalStringArray = (file: string, field: string, value: unknown): string[] =>
  value === undefined ? [] : requireStringArray(file, field, value);

const optionalString = (file: string, field: string, value: unknown): string | undefined => {
  if (value === undefined) return undefined;
  return requireString(file, field, value);
};

const deriveHomes = (file: string, field: string, value: unknown): Home[] => {
  const entries = requireArray(file, field, value);
  if (entries.length === 0) return fail(file, field, "must name at least one home");
  return entries.map((entry, index) => {
    const home = requireRecord(file, `${field}[${index}]`, entry);
    return {
      scope: requireString(file, `${field}[${index}].scope`, home.scope),
      allocator: requireString(file, `${field}[${index}].allocator`, home.allocator),
    };
  });
};

const deriveForms = (file: string, field: string, value: unknown): Form[] => {
  if (value === undefined) return [];
  const entries = requireArray(file, field, value);
  return entries.map((entry, index) => {
    const form = requireRecord(file, `${field}[${index}]`, entry);
    return {
      pattern: requireString(file, `${field}[${index}].pattern`, form.pattern),
      width: requirePositiveInteger(file, `${field}[${index}].width`, form.width),
      scoped: requireBoolean(file, `${field}[${index}].scoped`, form.scoped),
      allocator: requireString(file, `${field}[${index}].allocator`, form.allocator),
    };
  });
};

const deriveWidths = (file: string, field: string, value: unknown): RowWidths => {
  const widths = requireRecord(file, field, value);
  const allocation = requirePositiveInteger(file, `${field}.allocation`, widths.allocation);
  const accepted = requireArray(file, `${field}.accepted`, widths.accepted).map((entry, index) =>
    requirePositiveInteger(file, `${field}.accepted[${index}]`, entry),
  );
  if (accepted.length === 0) return fail(file, `${field}.accepted`, "must not be empty");
  if (!accepted.includes(allocation)) {
    return fail(file, `${field}.accepted`, "must contain the allocation width");
  }
  return { allocation, accepted };
};

const deriveRow = (file: string, index: number, value: unknown): Row => {
  const field = `rows[${index}]`;
  const entry = requireRecord(file, field, value);
  const prefix = requireString(file, `${field}.prefix`, entry.prefix);
  const bodyStyleRaw = requireString(file, `${field}.bodyStyle`, entry.bodyStyle);
  if (bodyStyleRaw !== "slug" && bodyStyleRaw !== "numeric") {
    fail(file, `${field}.bodyStyle`, 'must be "slug" or "numeric"');
  }
  const bodyStyle = bodyStyleRaw as "slug" | "numeric";
  const scoped = requireBoolean(file, `${field}.scoped`, entry.scoped);
  const status = requireString(file, `${field}.status`, entry.status);

  if (bodyStyle === "numeric") {
    if (entry.widths === undefined) {
      return fail(
        file,
        `${field}.widths`,
        "a numeric row must declare allocation and accepted widths",
      );
    }
    if (entry.width !== undefined) {
      return fail(file, `${field}.width`, "a numeric row must not declare width: not-applicable");
    }
    const allowanceRaw = entry.allowance;
    const allowance =
      allowanceRaw === undefined
        ? undefined
        : {
            scopeSegmentMinLength: requirePositiveInteger(
              file,
              `${field}.allowance.scopeSegmentMinLength`,
              requireRecord(file, `${field}.allowance`, allowanceRaw).scopeSegmentMinLength,
            ),
          };
    const row: Row = {
      kind: "row",
      prefix,
      identifies: requireString(file, `${field}.identifies`, entry.identifies),
      homes: deriveHomes(file, `${field}.homes`, entry.homes),
      bodyStyle,
      widths: deriveWidths(file, `${field}.widths`, entry.widths),
      scoped,
      forms: deriveForms(file, `${field}.forms`, entry.forms),
      status,
      evidence: optionalStringArray(file, `${field}.evidence`, entry.evidence),
      codeNative:
        entry.codeNative === undefined
          ? false
          : requireBoolean(file, `${field}.codeNative`, entry.codeNative),
      allocatable: status !== "retired",
      ...(optionalString(file, `${field}.notes`, entry.notes) === undefined
        ? {}
        : { notes: optionalString(file, `${field}.notes`, entry.notes) as string }),
      ...(allowance === undefined ? {} : { allowance }),
    };
    return row;
  }

  if (entry.width !== "not-applicable") {
    return fail(file, `${field}.width`, "a slug/code-native row must carry width: not-applicable");
  }
  if (entry.widths !== undefined) {
    return fail(file, `${field}.widths`, "a slug/code-native row must not declare numeric widths");
  }
  return {
    kind: "row",
    prefix,
    identifies: requireString(file, `${field}.identifies`, entry.identifies),
    homes: deriveHomes(file, `${field}.homes`, entry.homes),
    bodyStyle,
    width: "not-applicable",
    scoped,
    forms: deriveForms(file, `${field}.forms`, entry.forms),
    status,
    evidence: optionalStringArray(file, `${field}.evidence`, entry.evidence),
    codeNative:
      entry.codeNative === undefined
        ? false
        : requireBoolean(file, `${field}.codeNative`, entry.codeNative),
    allocatable: status !== "retired",
    ...(optionalString(file, `${field}.notes`, entry.notes) === undefined
      ? {}
      : { notes: optionalString(file, `${field}.notes`, entry.notes) as string }),
  };
};

const deriveGrandfather = (file: string, index: number, value: unknown): Grandfather => {
  const field = `grandfathered[${index}]`;
  const entry = requireRecord(file, field, value);
  const bodyStyleRaw = requireString(file, `${field}.observedBodyStyle`, entry.observedBodyStyle);
  if (bodyStyleRaw !== "slug" && bodyStyleRaw !== "numeric") {
    fail(file, `${field}.observedBodyStyle`, 'must be "slug" or "numeric"');
  }
  const semantics = requireString(file, `${field}.semantics`, entry.semantics);
  if (semantics !== "none-recorded") {
    fail(file, `${field}.semantics`, 'must be "none-recorded"');
  }
  const observedWidths = requireRecord(file, `${field}.observedWidths`, entry.observedWidths);
  return {
    kind: "grandfathered",
    prefix: requireString(file, `${field}.prefix`, entry.prefix),
    observedHomes: deriveHomes(file, `${field}.observedHomes`, entry.observedHomes),
    observedBodyStyle: bodyStyleRaw as "slug" | "numeric",
    observedWidths: {
      accepted: requireArray(file, `${field}.observedWidths.accepted`, observedWidths.accepted).map(
        (width, widthIndex) =>
          requirePositiveInteger(file, `${field}.observedWidths.accepted[${widthIndex}]`, width),
      ),
    },
    semantics: "none-recorded",
    evidence: requireString(file, `${field}.evidence`, entry.evidence),
    liveExamples: requireStringArray(file, `${field}.liveExamples`, entry.liveExamples),
    reason: requireString(file, `${field}.reason`, entry.reason),
    allocatable: false,
  };
};

const deriveExemption = (file: string, index: number, value: unknown): Exemption => {
  const field = `rules.exemptions[${index}]`;
  const entry = requireRecord(file, field, value);
  const kind = requireString(file, `${field}.kind`, entry.kind);
  const reason = requireString(file, `${field}.reason`, entry.reason);
  const valueText = optionalString(file, `${field}.value`, entry.value);
  const pattern = optionalString(file, `${field}.pattern`, entry.pattern);
  const prefix = optionalString(file, `${field}.prefix`, entry.prefix);
  const prefixPattern = optionalString(file, `${field}.prefixPattern`, entry.prefixPattern);
  if (
    valueText === undefined &&
    pattern === undefined &&
    prefix === undefined &&
    prefixPattern === undefined
  ) {
    return fail(file, field, "must declare a value, pattern, prefix or prefixPattern");
  }
  const exemption: Exemption = {
    kind,
    reason,
    ...(valueText === undefined ? {} : { value: valueText }),
    ...(pattern === undefined ? {} : { pattern }),
    ...(prefix === undefined ? {} : { prefix }),
    ...(prefixPattern === undefined ? {} : { prefixPattern }),
  };
  if (kind === "metavariable" || kind === "example") {
    const matchText = valueText ?? pattern ?? "";
    if (matchText.length === 0) {
      return fail(file, field, "a metavariable/example entry must declare a value or a pattern");
    }
    if (/[\^$[\]{}()|+\\]/.test(matchText)) {
      return fail(
        file,
        field,
        "a metavariable/example entry is an exact value or a * wildcard, never a regex",
      );
    }
  }
  return exemption;
};

const deriveInventory = (file: string, value: unknown): Inventory | undefined => {
  if (value === undefined) return undefined;
  const field = "inventory";
  const entry = requireRecord(file, field, value);
  const unaccounted = entry.unaccounted;
  if (typeof unaccounted !== "number" || !Number.isInteger(unaccounted) || unaccounted < 0) {
    fail(file, `${field}.unaccounted`, "must be a non-negative integer");
  }
  return {
    method: requireString(file, `${field}.method`, entry.method),
    corpus: requireString(file, `${field}.corpus`, entry.corpus),
    census: requireStringArray(file, `${field}.census`, entry.census),
    unaccounted: unaccounted as number,
    proseTokensExcluded: optionalStringArray(
      file,
      `${field}.proseTokensExcluded`,
      entry.proseTokensExcluded,
    ),
  };
};

// The accepted identity is the exact `id-prefix-register.v1`, not merely a
// supported major: a foreign document at the same major (`foo.v1`) is refused,
// so a differently named file is never loaded as the register (F-9).
const schemaVersionOf = (file: string, version: unknown): string => {
  const text = requireString(file, "schema_version", version);
  if (text === REGISTER_SCHEMA_VERSION) return text;
  const match = /^(?<family>.+)\.(?<major>v\d+)$/.exec(text);
  if (match?.groups === undefined) {
    return fail(
      file,
      "schema_version",
      `unrecognised schema version "${text}"; expected "${REGISTER_SCHEMA_VERSION}"`,
    );
  }
  const major = match.groups.major as string;
  if (major !== REGISTER_SCHEMA_MAJOR) {
    throw new RegisterError(
      "register.schema-major",
      `${file}: schema_version: unsupported register schema major "${major}" (version "${text}"); expected "${REGISTER_SCHEMA_MAJOR}" (${REGISTER_SCHEMA_VERSION})`,
    );
  }
  throw new RegisterError(
    "register.schema-major",
    `${file}: schema_version: "${text}" is not the identifier register; expected "${REGISTER_SCHEMA_VERSION}"`,
  );
};

export const deriveRegister = (document: unknown, file: string): Register => {
  const root = requireRecord(file, "register", document);
  const schemaVersion = schemaVersionOf(file, root.schema_version);
  const artifact = requireString(file, "artifact", root.artifact);

  const rules = requireRecord(file, "rules", root.rules);
  const grammarRaw = requireRecord(file, "rules.grammar", rules.grammar);
  const grammar: GrammarRules = {
    prefixMinLength: requirePositiveInteger(
      file,
      "rules.grammar.prefixMinLength",
      grammarRaw.prefixMinLength,
    ),
    prefixMaxLength: requirePositiveInteger(
      file,
      "rules.grammar.prefixMaxLength",
      grammarRaw.prefixMaxLength,
    ),
    segmentWordMinLength: requirePositiveInteger(
      file,
      "rules.grammar.segmentWordMinLength",
      grammarRaw.segmentWordMinLength,
    ),
    segmentWordMaxLength: requirePositiveInteger(
      file,
      "rules.grammar.segmentWordMaxLength",
      grammarRaw.segmentWordMaxLength,
    ),
    segmentPattern: requireString(file, "rules.grammar.segmentPattern", grammarRaw.segmentPattern),
    numericPattern: requireString(file, "rules.grammar.numericPattern", grammarRaw.numericPattern),
    separator: requireString(file, "rules.grammar.separator", grammarRaw.separator),
    casePolicy: requireString(file, "rules.grammar.casePolicy", grammarRaw.casePolicy),
  };

  const r5Raw = requireRecord(file, "rules.r5", rules.r5);
  const baseline = requireStringArray(file, "rules.r5.baseline", r5Raw.baseline);
  const r5: R5Rules = {
    minLength: requirePositiveInteger(file, "rules.r5.minLength", r5Raw.minLength),
    conditions: requireStringArray(file, "rules.r5.conditions", r5Raw.conditions),
    baseline,
    baselineReason: requireString(file, "rules.r5.baselineReason", r5Raw.baselineReason),
    admission: requireString(file, "rules.r5.admission", r5Raw.admission),
  };

  const r11Raw = requireRecord(file, "rules.r11", rules.r11);
  const abbreviations = requireArray(file, "rules.r11.abbreviations", r11Raw.abbreviations).map(
    (entry, index) => {
      const field = `rules.r11.abbreviations[${index}]`;
      const abbreviation = requireRecord(file, field, entry);
      return {
        value: requireString(file, `${field}.value`, abbreviation.value),
        meaning: requireString(file, `${field}.meaning`, abbreviation.meaning),
        admitted: requireStringArray(file, `${field}.admitted`, abbreviation.admitted),
        reason: requireString(file, `${field}.reason`, abbreviation.reason),
      };
    },
  );

  const r12Raw = requireRecord(file, "rules.r12", rules.r12);
  const citationRaw = requireRecord(file, "rules.scopeCitation", rules.scopeCitation);
  const exemptions = requireArray(file, "rules.exemptions", rules.exemptions).map((entry, index) =>
    deriveExemption(file, index, entry),
  );

  const scanRaw = requireRecord(file, "rules.scan", rules.scan);
  const exclude = requireArray(file, "rules.scan.exclude", scanRaw.exclude ?? []).map(
    (entry, index) => {
      const field = `rules.scan.exclude[${index}]`;
      const exclusion = requireRecord(file, field, entry);
      return {
        path: requireString(file, `${field}.path`, exclusion.path),
        reason: requireString(file, `${field}.reason`, exclusion.reason),
      };
    },
  );
  const scan: ScanRules = {
    registers: requireStringArray(file, "rules.scan.registers", scanRaw.registers),
    documents: requireStringArray(file, "rules.scan.documents", scanRaw.documents),
    contracts: requireStringArray(file, "rules.scan.contracts", scanRaw.contracts),
    exclude,
  };

  const extractRaw = requireRecord(file, "rules.extract", rules.extract);
  const extract: ExtractRules = {
    pattern: requireString(file, "rules.extract.pattern", extractRaw.pattern),
    prefixSplit: requireString(file, "rules.extract.prefixSplit", extractRaw.prefixSplit),
    read: requireStringArray(file, "rules.extract.read", extractRaw.read),
    skip: requireStringArray(file, "rules.extract.skip", extractRaw.skip),
  };

  const rows = requireArray(file, "rows", root.rows).map((entry, index) =>
    deriveRow(file, index, entry),
  );
  const rowByPrefix = new Map<string, Row>();
  for (const row of rows) {
    if (rowByPrefix.has(row.prefix)) {
      return fail(file, `rows.${row.prefix}`, "duplicate prefix row");
    }
    rowByPrefix.set(row.prefix, row);
  }

  const grandfatheredRaw = root.grandfathered ?? [];
  const grandfathered = requireArray(file, "grandfathered", grandfatheredRaw).map((entry, index) =>
    deriveGrandfather(file, index, entry),
  );
  const grandfatherByPrefix = new Map<string, Grandfather>();
  for (const entry of grandfathered) {
    if (grandfatherByPrefix.has(entry.prefix)) {
      return fail(file, `grandfathered.${entry.prefix}`, "duplicate grandfather entry");
    }
    if (rowByPrefix.has(entry.prefix)) {
      return fail(file, `grandfathered.${entry.prefix}`, "is also a registered row");
    }
    grandfatherByPrefix.set(entry.prefix, entry);
  }

  const inventory = deriveInventory(file, root.inventory);

  return {
    schemaVersion,
    artifact,
    rules: {
      grammar,
      r5,
      r11: { abbreviations },
      r12: {
        scoped: requireBoolean(file, "rules.r12.scoped", r12Raw.scoped),
        citation: requireString(file, "rules.r12.citation", r12Raw.citation),
      },
      scopeCitation: {
        bodyless: requireString(file, "rules.scopeCitation.bodyless", citationRaw.bodyless),
        definition: requireString(file, "rules.scopeCitation.definition", citationRaw.definition),
      },
      exemptions,
      scan,
      extract,
    },
    rows,
    grandfathered,
    exemptions,
    ...(inventory === undefined ? {} : { inventory }),
    rowByPrefix,
    grandfatherByPrefix,
    baseline: new Set(baseline),
  };
};

export const loadRegister = (options: LoadOptions = {}): Register => {
  const root = options.root ?? process.cwd();
  const registerPath = options.registerPath ?? REGISTER_PATH;
  let text: string;
  try {
    text = readFileSync(join(root, registerPath), "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new RegisterError(
      "register.unreadable",
      `${registerPath}: cannot read the identifier register (${detail})`,
    );
  }
  let document: unknown;
  try {
    document = parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new RegisterError(
      "register.parse",
      `${registerPath}: the register is not valid YAML (${detail})`,
    );
  }
  return deriveRegister(document, registerPath);
};

export const prefixOf = (token: string, separator: string): string => {
  const index = token.indexOf(separator);
  return index < 0 ? token : token.slice(0, index);
};

export const wildcardMatch = (pattern: string, token: string): boolean => {
  if (!pattern.includes("*")) return pattern === token;
  const escaped = pattern
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${escaped}$`).test(token);
};

const matchesPrefixPattern = (pattern: string, prefix: string): boolean => {
  try {
    return new RegExp(`^(?:${pattern})$`).test(prefix);
  } catch {
    return false;
  }
};

export const exemptionForToken = (register: Register, token: string): Exemption | undefined => {
  const separator = register.rules.grammar.separator;
  const prefix = prefixOf(token, separator);
  return register.exemptions.find((exemption) => {
    if (exemption.value !== undefined && exemption.value === token) return true;
    if (exemption.pattern !== undefined && wildcardMatch(exemption.pattern, token)) return true;
    if (exemption.prefix !== undefined && exemption.prefix === prefix) return true;
    if (exemption.prefixPattern !== undefined) {
      return matchesPrefixPattern(exemption.prefixPattern, prefix);
    }
    return false;
  });
};

export const isPrefixAccounted = (register: Register, prefix: string): boolean => {
  if (register.rowByPrefix.has(prefix)) return true;
  if (register.grandfatherByPrefix.has(prefix)) return true;
  return register.exemptions.some((exemption) => {
    if (exemption.prefix !== undefined && exemption.prefix === prefix) return true;
    if (
      exemption.prefixPattern !== undefined &&
      matchesPrefixPattern(exemption.prefixPattern, prefix)
    ) {
      return true;
    }
    const sample = exemption.value ?? exemption.pattern;
    return sample !== undefined && prefixOf(sample, register.rules.grammar.separator) === prefix;
  });
};

export const requireAllocatablePrefix = (register: Register, prefix: string): Row => {
  const row = register.rowByPrefix.get(prefix);
  if (row !== undefined) {
    // A retired row keeps its place and still resolves, but it is never an
    // allocation source (DEC-9).
    if (!row.allocatable) {
      throw new RegisterError(
        "register.not-allocatable",
        `${prefix}: row status "${row.status}" is not an allocation source`,
      );
    }
    return row;
  }
  if (register.grandfatherByPrefix.has(prefix)) {
    throw new RegisterError(
      "register.not-allocatable",
      `${prefix}: a grandfathered prefix is accounted for, never a source for new identifiers`,
    );
  }
  throw new RegisterError(
    "register.not-allocatable",
    `${prefix}: no registered row allocates this prefix`,
  );
};
