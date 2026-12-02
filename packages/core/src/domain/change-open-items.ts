/**
 * The typed open-items domain (GH-434 F-1, F-6; DM-1..DM-4; AC-F1-2, AC-F6-1).
 *
 * Pure and total over injected values: no clock, no filesystem, no network and
 * no YAML parser. The document is validated here, the canonical bytes are
 * emitted here, and the identifier grammar is the injected
 * `change-register-grammar` contract value (DEC-17) — the delivered register
 * loader stays the only reader and parser of the register document.
 */
import {
  CHANGE_BLOCKER_FIELDS,
  CHANGE_DECISION_FIELDS,
  CHANGE_GENERATION_PATTERN,
  CHANGE_IDEMPOTENCY_KEY_PATTERN,
  CHANGE_OPEN_ITEMS_LISTS,
  CHANGE_OPEN_ITEMS_MAX_BYTES,
  CHANGE_OPEN_ITEMS_SCHEMA_ID,
  CHANGE_QUESTION_FIELDS,
  CHANGE_RECEIPT_OUTCOMES,
  type ChangeBlockerItem,
  type ChangeDecisionItem,
  type ChangeOpenItemsDocument,
  type ChangeOpenItemsList,
  type ChangeQuestionItem,
  type ChangeReceipt,
  type ChangeRegisterGrammar,
  type ChangeRegisterGrammarRow,
} from "#contracts";
import { sha256Hex } from "./sha256.js";

/** The tracker work-item ref grammar a document header must satisfy. */
export const CHANGE_REF_PATTERN = "^[A-Z][A-Z0-9]*-[0-9]+$" as const;

/** The ISO-8601 UTC timestamp shape the document records (seconds or ms). */
export const CHANGE_TIMESTAMP_PATTERN =
  "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]+)?Z$" as const;

/** The calendar-date shape a question expiry may use. */
export const CHANGE_DATE_PATTERN = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" as const;

/** The required header keys (the receipt is optional, DM-3). */
export const CHANGE_OPEN_ITEMS_REQUIRED_HEADER_KEYS = [
  "schemaVersion",
  "changeRef",
  "revision",
  "generatedBy",
] as const;

/** One validation issue: a typed code, the offending field and a safe detail. */
export type ChangeIssue = {
  readonly code: "change.schema.invalid";
  readonly field: string;
  readonly detail: string;
};

/** The parse outcome: a typed document or the schema issues. */
export type ChangeOpenItemsParseResult =
  | { readonly ok: true; readonly document: ChangeOpenItemsDocument }
  | { readonly ok: false; readonly issues: readonly ChangeIssue[] };

/** One string the secret scan reads, with the field it came from. */
export type ChangeScannedString = {
  readonly field: string;
  readonly value: string;
};

/**
 * The deterministic secret-suspicion corpus the write path scans.
 *
 * A hit names the field only, never the material. These are the delivered
 * scanner's committed content classes, restated as data for the pure tier.
 */
export const CHANGE_SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bghp_[A-Za-z0-9]{20,}\b/u,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/u,
  /\b(?:api[_-]?key|secret|token|password)\s*[:=]\s*["']?[A-Za-z0-9_./+-]{16,}/iu,
];

/**
 * The injected grammar value with its declared length bounds.
 *
 * The base `ChangeRegisterGrammar` contract carries the patterns, the case
 * policy and the rows; the delivered loader also declares the prefix and
 * segment word bounds, so the edge maps them into this structurally extended
 * value. A missing bound is not invented: the shape checks still run.
 */
export type ChangeRegisterGrammarValue = ChangeRegisterGrammar & {
  readonly prefixMinLength?: number;
  readonly prefixMaxLength?: number;
  readonly segmentWordMinLength?: number;
  readonly segmentWordMaxLength?: number;
};

/** The injected facts the full validation consumes. */
export type ChangeOpenItemsContext = {
  /** The register grammar value mapped from the delivered loader's rows (DEC-17). */
  readonly grammar: ChangeRegisterGrammarValue;
  /** The change's own declared phase identifiers (`PH-`); absent = no membership check. */
  readonly phaseIdentifiers?: readonly string[];
  /** The change's own declared decision identifiers (`DEC-`). */
  readonly decisionIdentifiers?: readonly string[];
  /** The commands a cite may name (command policy); absent = no command may be cited. */
  readonly citedCommands?: readonly string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const matches = (pattern: string, value: string): boolean => new RegExp(pattern, "u").test(value);

const isTimestamp = (value: unknown): value is string =>
  typeof value === "string" && matches(CHANGE_TIMESTAMP_PATTERN, value);

const isTimestampOrDate = (value: unknown): value is string =>
  typeof value === "string" &&
  (matches(CHANGE_TIMESTAMP_PATTERN, value) || matches(CHANGE_DATE_PATTERN, value));

const issue = (field: string, detail: string): ChangeIssue => ({
  code: "change.schema.invalid",
  field,
  detail,
});

/** The byte length of a string in UTF-8 (the cap unit). */
export const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

const closedKeys = (
  record: Record<string, unknown>,
  field: string,
  required: readonly string[],
  optional: readonly string[],
  issues: ChangeIssue[],
): void => {
  const allowed = new Set<string>([...required, ...optional]);
  for (const key of required) {
    if (!Object.hasOwn(record, key))
      issues.push(issue(`${field}.${key}`, "required key is absent"));
  }
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) issues.push(issue(`${field}.${key}`, "undeclared key"));
  }
};

const readRef = (record: Record<string, unknown>, field: string, issues: ChangeIssue[]): void => {
  const value = record.ref;
  if (value === undefined) return;
  if (!isPositiveInteger(value)) {
    issues.push(
      issue(
        `${field}.ref`,
        "ref must be a positive integer: a catalog identifier is never a within-file reference",
      ),
    );
  }
};

const readTimestamp = (
  record: Record<string, unknown>,
  field: string,
  issues: ChangeIssue[],
): void => {
  const value = record[field];
  if (value === undefined) return;
  if (!isTimestamp(value)) issues.push(issue(field, "must be an ISO-8601 UTC timestamp"));
};

const readOptionalString = (
  record: Record<string, unknown>,
  field: string,
  issues: ChangeIssue[],
): void => {
  const value = record[field];
  if (value === undefined || value === null) return;
  if (!isNonEmptyString(value)) issues.push(issue(field, "must be a non-empty string"));
};

const parseBlocker = (
  raw: unknown,
  index: number,
  issues: ChangeIssue[],
): ChangeBlockerItem | undefined => {
  const field = `blockers[${String(index)}]`;
  const before = issues.length;
  if (!isRecord(raw)) {
    issues.push(issue(field, "must be a mapping"));
    return undefined;
  }
  closedKeys(raw, field, CHANGE_BLOCKER_FIELDS.required, CHANGE_BLOCKER_FIELDS.optional, issues);
  readRef(raw, field, issues);
  for (const key of ["text", "owner"] as const) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      issues.push(issue(`${field}.${key}`, "must be a non-empty string"));
    }
  }
  if (raw.due !== undefined && !(typeof raw.due === "string" && raw.due.startsWith("PH-"))) {
    issues.push(issue(`${field}.due`, "must be a PH- phase reference"));
  }
  readTimestamp(raw, `${field}.raisedAt`, issues);
  if (issues.length > before) return undefined;
  return {
    ref: raw.ref as number,
    text: raw.text as string,
    owner: raw.owner as string,
    due: raw.due as string,
    raisedAt: raw.raisedAt as string,
  };
};

const parseQuestion = (
  raw: unknown,
  index: number,
  issues: ChangeIssue[],
): ChangeQuestionItem | undefined => {
  const field = `questions[${String(index)}]`;
  const before = issues.length;
  if (!isRecord(raw)) {
    issues.push(issue(field, "must be a mapping"));
    return undefined;
  }
  closedKeys(raw, field, CHANGE_QUESTION_FIELDS.required, CHANGE_QUESTION_FIELDS.optional, issues);
  readRef(raw, field, issues);
  for (const key of ["text", "owner"] as const) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      issues.push(issue(`${field}.${key}`, "must be a non-empty string"));
    }
  }
  if (raw.oq !== undefined && !(typeof raw.oq === "string" && raw.oq.startsWith("OQ-"))) {
    issues.push(issue(`${field}.oq`, "must be an OQ- reference"));
  }
  readTimestamp(raw, `${field}.askedAt`, issues);
  readTimestamp(raw, `${field}.answeredAt`, issues);
  if (raw.expires !== undefined && raw.expires !== null && !isTimestampOrDate(raw.expires)) {
    issues.push(issue(`${field}.expires`, "must be an ISO-8601 date or timestamp"));
  }
  readOptionalString(raw, `${field}.default`, issues);
  readOptionalString(raw, `${field}.answer`, issues);
  const hasDefault = isNonEmptyString(raw.default);
  const hasExpiry = raw.expires !== undefined && raw.expires !== null;
  if (hasDefault && !hasExpiry) {
    issues.push(issue(`${field}.expires`, "a question with a default must carry its expiry"));
  }
  if (!hasDefault && hasExpiry) {
    issues.push(
      issue(`${field}.expires`, "an owner gate carries no default and cannot be closed by expiry"),
    );
  }
  if (issues.length > before) return undefined;
  return {
    ref: raw.ref as number,
    text: raw.text as string,
    owner: raw.owner as string,
    askedAt: raw.askedAt as string,
    ...(isNonEmptyString(raw.oq) ? { oq: raw.oq } : {}),
    ...(isNonEmptyString(raw.expires) ? { expires: raw.expires } : {}),
    ...(isNonEmptyString(raw.default) ? { default: raw.default } : {}),
    ...(isNonEmptyString(raw.answer) ? { answer: raw.answer } : {}),
    ...(isNonEmptyString(raw.answeredAt) ? { answeredAt: raw.answeredAt } : {}),
  };
};

const parseDecision = (
  raw: unknown,
  index: number,
  issues: ChangeIssue[],
): ChangeDecisionItem | undefined => {
  const field = `decisions[${String(index)}]`;
  const before = issues.length;
  if (!isRecord(raw)) {
    issues.push(issue(field, "must be a mapping"));
    return undefined;
  }
  closedKeys(raw, field, CHANGE_DECISION_FIELDS.required, CHANGE_DECISION_FIELDS.optional, issues);
  readRef(raw, field, issues);
  for (const key of ["text", "owner"] as const) {
    if (raw[key] !== undefined && !isNonEmptyString(raw[key])) {
      issues.push(issue(`${field}.${key}`, "must be a non-empty string"));
    }
  }
  if (raw.due !== undefined && !(typeof raw.due === "string" && raw.due.startsWith("PH-"))) {
    issues.push(issue(`${field}.due`, "must be a PH- phase reference"));
  }
  readTimestamp(raw, `${field}.raisedAt`, issues);
  if (raw.cites !== undefined) {
    if (!Array.isArray(raw.cites)) {
      issues.push(issue(`${field}.cites`, "must be a list of identifiers"));
    } else {
      for (const [citeIndex, cite] of raw.cites.entries()) {
        if (!isNonEmptyString(cite)) {
          issues.push(issue(`${field}.cites[${String(citeIndex)}]`, "must be a non-empty string"));
        }
      }
    }
  }
  if (issues.length > before) return undefined;
  return {
    ref: raw.ref as number,
    text: raw.text as string,
    owner: raw.owner as string,
    due: raw.due as string,
    raisedAt: raw.raisedAt as string,
    ...(Array.isArray(raw.cites) ? { cites: (raw.cites as readonly string[]).map(String) } : {}),
  };
};

const parseReceipt = (raw: unknown, issues: ChangeIssue[]): ChangeReceipt | undefined => {
  const before = issues.length;
  if (!isRecord(raw)) {
    issues.push(issue("receipt", "must be a mapping"));
    return undefined;
  }
  for (const key of Object.keys(raw)) {
    if (!["key", "outcome"].includes(key)) issues.push(issue(`receipt.${key}`, "undeclared key"));
  }
  const key = raw.key;
  const outcome = raw.outcome;
  if (!(typeof key === "string" && matches(CHANGE_IDEMPOTENCY_KEY_PATTERN, key))) {
    issues.push(issue("receipt.key", "must be an idempotency key"));
  }
  if (
    typeof outcome !== "string" ||
    !(CHANGE_RECEIPT_OUTCOMES as readonly string[]).includes(outcome)
  ) {
    issues.push(issue("receipt.outcome", "must be a declared receipt outcome"));
  }
  if (issues.length > before) return undefined;
  return { key: key as string, outcome: outcome as ChangeReceipt["outcome"] };
};

/**
 * Parse and structurally validate a decoded open-items value.
 *
 * The closed header and per-list key sets are checked in both directions, so an
 * undeclared key (`next_actions`, `tasks`, `closedAt`, ...) is a refusal and a
 * closed record is not representable. `ref` is a positive number, never a
 * catalog identifier.
 */
export const parseOpenItemsValue = (value: unknown): ChangeOpenItemsParseResult => {
  const issues: ChangeIssue[] = [];
  if (!isRecord(value)) return { ok: false, issues: [issue("document", "must be a mapping")] };
  closedKeys(
    value,
    "document",
    [...CHANGE_OPEN_ITEMS_REQUIRED_HEADER_KEYS, ...CHANGE_OPEN_ITEMS_LISTS],
    ["receipt"],
    issues,
  );
  if (value.schemaVersion !== CHANGE_OPEN_ITEMS_SCHEMA_ID) {
    issues.push(issue("schemaVersion", `must be ${CHANGE_OPEN_ITEMS_SCHEMA_ID}`));
  }
  if (typeof value.changeRef !== "string" || !matches(CHANGE_REF_PATTERN, value.changeRef)) {
    issues.push(issue("changeRef", "must be a tracker work-item ref"));
  }
  if (!isPositiveInteger(value.revision)) {
    issues.push(issue("revision", "must be a positive integer"));
  }
  if (!isNonEmptyString(value.generatedBy)) {
    issues.push(issue("generatedBy", "must be a non-empty string"));
  }
  const receipt = value.receipt === undefined ? undefined : parseReceipt(value.receipt, issues);
  for (const list of CHANGE_OPEN_ITEMS_LISTS) {
    if (!Array.isArray(value[list])) issues.push(issue(list, "must be a list"));
  }
  const blockers = Array.isArray(value.blockers)
    ? value.blockers.flatMap((raw, index) => {
        const item = parseBlocker(raw, index, issues);
        return item === undefined ? [] : [item];
      })
    : [];
  const questions = Array.isArray(value.questions)
    ? value.questions.flatMap((raw, index) => {
        const item = parseQuestion(raw, index, issues);
        return item === undefined ? [] : [item];
      })
    : [];
  const decisions = Array.isArray(value.decisions)
    ? value.decisions.flatMap((raw, index) => {
        const item = parseDecision(raw, index, issues);
        return item === undefined ? [] : [item];
      })
    : [];
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    document: {
      schemaVersion: CHANGE_OPEN_ITEMS_SCHEMA_ID,
      changeRef: value.changeRef as string,
      revision: value.revision as number,
      generatedBy: value.generatedBy as string,
      ...(receipt === undefined ? {} : { receipt }),
      blockers,
      questions,
      decisions,
    },
  };
};

/** Every string the document would write, with its field (AC-F6-1). */
export const scannedStrings = (document: ChangeOpenItemsDocument): ChangeScannedString[] => {
  const entries: ChangeScannedString[] = [
    { field: "changeRef", value: document.changeRef },
    { field: "generatedBy", value: document.generatedBy },
  ];
  for (const [index, item] of document.blockers.entries()) {
    entries.push({ field: `blockers[${String(index)}].text`, value: item.text });
    entries.push({ field: `blockers[${String(index)}].owner`, value: item.owner });
    entries.push({ field: `blockers[${String(index)}].due`, value: item.due });
  }
  for (const [index, item] of document.questions.entries()) {
    entries.push({ field: `questions[${String(index)}].text`, value: item.text });
    entries.push({ field: `questions[${String(index)}].owner`, value: item.owner });
    if (item.default !== undefined) {
      entries.push({ field: `questions[${String(index)}].default`, value: item.default });
    }
    if (item.answer !== undefined) {
      entries.push({ field: `questions[${String(index)}].answer`, value: item.answer });
    }
  }
  for (const [index, item] of document.decisions.entries()) {
    entries.push({ field: `decisions[${String(index)}].text`, value: item.text });
    entries.push({ field: `decisions[${String(index)}].owner`, value: item.owner });
    for (const cite of item.cites ?? []) {
      entries.push({ field: `decisions[${String(index)}].cites`, value: cite });
    }
  }
  return entries;
};

/**
 * The secret scan over every written string.
 *
 * A hit names the field and never echoes the material. The scan is total: an
 * empty pattern list scans nothing.
 */
export const secretScanViolations = (
  document: ChangeOpenItemsDocument,
  patterns: readonly RegExp[] = CHANGE_SECRET_PATTERNS,
): ChangeIssue[] =>
  scannedStrings(document)
    .filter((entry) => patterns.some((pattern) => pattern.test(entry.value)))
    .map((entry) => issue(entry.field, "a secret-shaped value is refused and never echoed"));

const rowFor = (
  grammar: ChangeRegisterGrammarValue,
  prefix: string,
): ChangeRegisterGrammarRow | undefined => grammar.rows.find((row) => row.prefix === prefix);

const segmentsOf = (token: string, separator: string): readonly string[] => token.split(separator);

const segmentPatternOf = (grammar: ChangeRegisterGrammarValue): RegExp =>
  grammar.casePolicy === "uppercase"
    ? /^[A-Z][A-Z0-9_]*$/u
    : new RegExp(grammar.segmentPattern, "u");

const numericPatternOf = (grammar: ChangeRegisterGrammarValue): RegExp =>
  new RegExp(grammar.numericPattern, "u");

/**
 * Validate one identifier token against the injected register grammar (DEC-17).
 *
 * The function is total over the value: it never reads the register document
 * and never parses YAML. A prefix outside the grammar, a segment outside the
 * declared shape or case, and a numeric body outside the row's accepted widths
 * are violations. The scoped form (`PH-01-S01`) is admitted exactly as the
 * delivered analyzer admits it: a numeric row whose final segment is not
 * numeric is a scope-qualified identifier.
 */
export const identifierViolations = (
  token: string,
  grammar: ChangeRegisterGrammarValue,
  field: string,
): ChangeIssue[] => {
  const separator = grammar.separator;
  const parts = segmentsOf(token, separator);
  const prefix = parts[0] ?? "";
  if (
    (grammar.prefixMinLength !== undefined && prefix.length < grammar.prefixMinLength) ||
    (grammar.prefixMaxLength !== undefined && prefix.length > grammar.prefixMaxLength)
  ) {
    return [issue(field, "identifier prefix length is outside the declared bounds")];
  }
  const row = rowFor(grammar, prefix);
  if (row === undefined) return [issue(field, `prefix ${prefix} is not registered`)];
  const rest = parts.slice(1);
  if (rest.length === 0) return [issue(field, "identifier has no body")];
  const segmentPattern = segmentPatternOf(grammar);
  const numericPattern = numericPatternOf(grammar);
  if (!segmentPattern.test(prefix)) {
    return [issue(field, "identifier prefix is outside the declared case and shape")];
  }
  for (const segment of rest) {
    if (segment.length === 0) return [issue(field, "identifier has an empty segment")];
    if (numericPattern.test(segment)) continue;
    if (!segmentPattern.test(segment)) {
      return [issue(field, "identifier segment is outside the declared case and shape")];
    }
    if (
      grammar.segmentWordMinLength !== undefined &&
      segment.length < grammar.segmentWordMinLength
    ) {
      return [issue(field, "identifier segment is shorter than the declared minimum")];
    }
    if (
      grammar.segmentWordMaxLength !== undefined &&
      segment.length > grammar.segmentWordMaxLength
    ) {
      return [issue(field, "identifier segment is longer than the declared maximum")];
    }
  }
  if (row.bodyStyle === "slug") return [];
  const last = rest[rest.length - 1] ?? "";
  if (!numericPattern.test(last)) {
    return rest.length === 1 ? [issue(field, "identifier carries no item body")] : [];
  }
  if (!row.widths.includes(last.length)) {
    return [issue(field, `${prefix}- body width is outside the accepted set`)];
  }
  return [];
};

const membershipViolation = (
  token: string,
  declared: readonly string[] | undefined,
  field: string,
  noun: string,
): ChangeIssue[] =>
  declared === undefined || declared.length === 0 || declared.includes(token)
    ? []
    : [issue(field, `${token} is not a declared ${noun} of this change`)];

/** The reference and command-policy rules over the document's citations (AC-F6-1). */
export const referenceViolations = (
  document: ChangeOpenItemsDocument,
  context: ChangeOpenItemsContext,
): ChangeIssue[] => {
  const issues: ChangeIssue[] = [];
  for (const [index, item] of document.blockers.entries()) {
    const field = `blockers[${String(index)}].due`;
    issues.push(...identifierViolations(item.due, context.grammar, field));
    issues.push(...membershipViolation(item.due, context.phaseIdentifiers, field, "phase"));
  }
  for (const [index, item] of document.questions.entries()) {
    if (item.oq !== undefined) {
      issues.push(
        ...identifierViolations(item.oq, context.grammar, `questions[${String(index)}].oq`),
      );
    }
  }
  for (const [index, item] of document.decisions.entries()) {
    const dueField = `decisions[${String(index)}].due`;
    issues.push(...identifierViolations(item.due, context.grammar, dueField));
    issues.push(...membershipViolation(item.due, context.phaseIdentifiers, dueField, "phase"));
    for (const [citeIndex, cite] of (item.cites ?? []).entries()) {
      const field = `decisions[${String(index)}].cites[${String(citeIndex)}]`;
      if (/\s/u.test(cite)) {
        const allowed = context.citedCommands ?? [];
        if (!allowed.includes(cite)) {
          issues.push(issue(field, "cited command is outside the command policy"));
        }
        continue;
      }
      issues.push(...identifierViolations(cite, context.grammar, field));
      const prefix = segmentsOf(cite, context.grammar.separator)[0] ?? "";
      if (prefix === "DEC") {
        issues.push(...membershipViolation(cite, context.decisionIdentifiers, field, "decision"));
      }
    }
  }
  return issues;
};

/** The canonical YAML emitter: one pinned serializer with LF endings (AC-F1-4). */
const quote = (value: string): string => JSON.stringify(value);

const emitItem = (
  lines: string[],
  item: ChangeBlockerItem | ChangeQuestionItem | ChangeDecisionItem,
): void => {
  lines.push(`  - ref: ${String(item.ref)}`);
  lines.push(`    text: ${quote(item.text)}`);
  for (const key of [
    "owner",
    "due",
    "raisedAt",
    "oq",
    "askedAt",
    "expires",
    "default",
    "answer",
    "answeredAt",
  ]) {
    const value = (item as unknown as Record<string, unknown>)[key];
    if (typeof value === "string") lines.push(`    ${key}: ${quote(value)}`);
  }
  const cites = (item as ChangeDecisionItem).cites;
  if (cites !== undefined && cites.length > 0) {
    lines.push("    cites:");
    for (const cite of cites) lines.push(`      - ${quote(cite)}`);
  }
};

/**
 * Emit the canonical bytes of a parsed document.
 *
 * Key order, quoting and the LF ending are fixed, so an unchanged document
 * re-emits byte for byte and any hand edit is detectable.
 */
export const canonicalOpenItemsBytes = (document: ChangeOpenItemsDocument): string => {
  const lines: string[] = [];
  lines.push(`schemaVersion: ${quote(document.schemaVersion)}`);
  lines.push(`changeRef: ${quote(document.changeRef)}`);
  lines.push(`revision: ${String(document.revision)}`);
  lines.push(`generatedBy: ${quote(document.generatedBy)}`);
  if (document.receipt !== undefined) {
    lines.push("receipt:");
    lines.push(`  key: ${quote(document.receipt.key)}`);
    lines.push(`  outcome: ${quote(document.receipt.outcome)}`);
  }
  const lists: readonly {
    readonly name: ChangeOpenItemsList;
    readonly items: readonly (ChangeBlockerItem | ChangeQuestionItem | ChangeDecisionItem)[];
  }[] = [
    { name: "blockers", items: document.blockers },
    { name: "questions", items: document.questions },
    { name: "decisions", items: document.decisions },
  ];
  for (const list of lists) {
    if (list.items.length === 0) {
      lines.push(`${list.name}: []`);
      continue;
    }
    lines.push(`${list.name}:`);
    for (const item of list.items) emitItem(lines, item);
  }
  return `${lines.join("\n")}\n`;
};

/** The canonical byte length, compared with the declared cap. */
export const openItemsByteLength = (document: ChangeOpenItemsDocument): number =>
  utf8Length(canonicalOpenItemsBytes(document));

/**
 * The full write validation (AC-F6-1): the byte cap, the identifier grammar of
 * the injected value, reference resolution, the command policy and the secret
 * scan. A non-empty list means the write must refuse and land zero bytes.
 */
export const validateOpenItemsDocument = (
  document: ChangeOpenItemsDocument,
  context: ChangeOpenItemsContext,
): ChangeIssue[] => {
  const issues: ChangeIssue[] = [];
  if (openItemsByteLength(document) > CHANGE_OPEN_ITEMS_MAX_BYTES) {
    issues.push(issue("document", `exceeds ${String(CHANGE_OPEN_ITEMS_MAX_BYTES)} UTF-8 bytes`));
  }
  issues.push(...referenceViolations(document, context));
  issues.push(...secretScanViolations(document));
  return issues;
};

/** Derive the deterministic idempotency key for one command application (DEC-5). */
export const deriveChangeIdempotencyKey = (
  parts: readonly (string | number | undefined)[],
): string =>
  `idem-${sha256Hex(parts.map((part) => (part === undefined ? "" : String(part))).join("\u0000")).slice(0, 32)}`;

/** The next content revision: a content write increments, a refusal never does. */
export const nextRevision = (document: ChangeOpenItemsDocument): number => document.revision + 1;

/** Replace the receipt after an applied or refused write (DM-3). */
export const withReceipt = (
  document: ChangeOpenItemsDocument,
  receipt: ChangeReceipt,
): ChangeOpenItemsDocument => ({ ...document, receipt });

/** The highest within-file ref currently used (0 when the document is empty). */
export const highestRef = (document: ChangeOpenItemsDocument): number =>
  Math.max(
    0,
    ...document.blockers.map((item) => item.ref),
    ...document.questions.map((item) => item.ref),
    ...document.decisions.map((item) => item.ref),
  );

/** One open-item entry in ranked order (F-2: blockers, questions, decisions). */
export type RankedOpenItem =
  | { readonly list: "blockers"; readonly item: ChangeBlockerItem }
  | { readonly list: "questions"; readonly item: ChangeQuestionItem }
  | { readonly list: "decisions"; readonly item: ChangeDecisionItem };

const rankOf = (item: ChangeBlockerItem | ChangeQuestionItem | ChangeDecisionItem): string =>
  "raisedAt" in item ? item.raisedAt : item.askedAt;

/**
 * Rank the open items: blockers, then questions, then decisions; oldest first,
 * then the within-file ref ascending (AC-F2-1's declared order).
 */
export const rankedOpenItems = (document: ChangeOpenItemsDocument): readonly RankedOpenItem[] => {
  const byAgeThenRef = <T extends ChangeBlockerItem | ChangeQuestionItem | ChangeDecisionItem>(
    left: T,
    right: T,
  ): number => {
    const age = rankOf(left).localeCompare(rankOf(right));
    return age !== 0 ? age : left.ref - right.ref;
  };
  return [
    ...[...document.blockers]
      .sort(byAgeThenRef)
      .map((item) => ({ list: "blockers" as const, item })),
    ...[...document.questions]
      .sort(byAgeThenRef)
      .map((item) => ({ list: "questions" as const, item })),
    ...[...document.decisions]
      .sort(byAgeThenRef)
      .map((item) => ({ list: "decisions" as const, item })),
  ];
};

/** Append one item, returning a document at the next revision (AC-F1-1). */
export const addOpenItem = (
  document: ChangeOpenItemsDocument,
  list: ChangeOpenItemsList,
  item: ChangeBlockerItem | ChangeQuestionItem | ChangeDecisionItem,
): ChangeOpenItemsDocument => {
  const next = { ...document, revision: nextRevision(document) };
  if (list === "blockers") {
    return { ...next, blockers: [...document.blockers, item as ChangeBlockerItem] };
  }
  if (list === "questions") {
    return { ...next, questions: [...document.questions, item as ChangeQuestionItem] };
  }
  return { ...next, decisions: [...document.decisions, item as ChangeDecisionItem] };
};

/** Remove one item by its within-file ref, returning a document at the next revision. */
export const removeOpenItem = (
  document: ChangeOpenItemsDocument,
  list: ChangeOpenItemsList,
  ref: number,
): ChangeOpenItemsDocument => {
  const next = { ...document, revision: nextRevision(document) };
  if (list === "blockers") {
    return { ...next, blockers: document.blockers.filter((item) => item.ref !== ref) };
  }
  if (list === "questions") {
    return { ...next, questions: document.questions.filter((item) => item.ref !== ref) };
  }
  return { ...next, decisions: document.decisions.filter((item) => item.ref !== ref) };
};

/** The verified-empty document a first write starts from (AC-F1-1). */
export const emptyOpenItemsDocument = (
  changeRef: string,
  generatedBy: string,
): ChangeOpenItemsDocument => ({
  schemaVersion: CHANGE_OPEN_ITEMS_SCHEMA_ID,
  changeRef,
  revision: 0,
  generatedBy,
  blockers: [],
  questions: [],
  decisions: [],
});

/** Whether a generation token has the declared `gen-<n>` shape (DM-4). */
export const isGenerationToken = (value: string): boolean =>
  new RegExp(CHANGE_GENERATION_PATTERN, "u").test(value);

/** Whether the document carries any open item. */
export const hasOpenItems = (document: ChangeOpenItemsDocument): boolean =>
  document.blockers.length + document.questions.length + document.decisions.length > 0;
