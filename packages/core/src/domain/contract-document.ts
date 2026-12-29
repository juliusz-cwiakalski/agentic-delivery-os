/**
 * The contract document's closed shape, canonical emission and byte cap
 * (GH-435 F-1; DM-1, DM-2, DM-8; AC-F1-1..AC-F1-4, AC-F1-9, AC-F1-11).
 *
 * Pure by construction: YAML arrives through the injected `ContractYamlPort`,
 * and this module imports no filesystem, path or process module. The parsed
 * value is validated once at the edge and passed inward typed.
 */
import {
  COMMIT_TYPES,
  CONTEXT_BUNDLE_CONTEXT_FOR_KEYS,
  CONTEXT_BUNDLE_ROLES,
  CONTEXT_BUNDLE_SECTION_ORDER,
  CONTRACT_ACCESS_VALUES,
  CONTRACT_COMMAND_ORIGINS,
  CONTRACT_COMMAND_TIMEOUT_MS_MAX,
  CONTRACT_DEFAULT_ACCESS,
  CONTRACT_DEFAULT_EDIT,
  CONTRACT_DEFAULT_EXECUTOR,
  CONTRACT_DELIVERY_TEXT_MAX,
  CONTRACT_DELIVERY_TITLE_MAX,
  CONTRACT_EDIT_VALUES,
  CONTRACT_EXECUTORS,
  CONTRACT_FACT_CHECK_KINDS,
  CONTRACT_FLAGS,
  CONTRACT_KINDS,
  CONTRACT_MAX_BYTES,
  CONTRACT_MAX_NOTES,
  CONTRACT_MILESTONE_NONE,
  CONTRACT_PATH_LOCK_VALUES,
  CONTRACT_REQUIRED_HEADER_KEYS,
  CONTRACT_SCHEMA_ID,
  CONTRACT_SECTIONS,
  type ContextBundleSection,
  type ContractAccess,
  type ContractChangeType,
  type ContractCommandDefinition,
  type ContractCommandOrigin,
  type ContractCommandSlot,
  type ContractCommandSpec,
  type ContractContextFor,
  type ContractContextForRole,
  type ContractCriterion,
  type ContractCriterionVector,
  type ContractDeliveryRequest,
  type ContractDocument,
  type ContractEdit,
  type ContractExecutor,
  type ContractFact,
  type ContractFailure,
  type ContractFlag,
  type ContractGoal,
  type ContractImpactAnswer,
  type ContractInterfaceItem,
  type ContractKind,
  type ContractMilestoneExpectation,
  type ContractNonGoal,
  type ContractNote,
  type ContractOpenQuestion,
  type ContractParseResult,
  type ContractPath,
  type ContractPathLock,
  type ContractProofObligation,
  type ContractProofTest,
  type ContractRemovedFlag,
  type ContractRisk,
  type ContractSquash,
  type ContractWorkPhase,
  type ContractWorkStep,
  type DeliveryStaticCheckId,
} from "#contracts";
import { obligationGuardIssues } from "./obligation-status.js";
import { parseStaticCheckCitations } from "./static-checks.js";

/** Determinatives a phase title never starts with; a title starts with its verb. */
const TITLE_DETERMINERS = new Set([
  "the",
  "a",
  "an",
  "this",
  "that",
  "these",
  "those",
  "all",
  "some",
  "every",
  "each",
  "any",
  "no",
]);

/**
 * The imperative verbs a phase title's first word must be one of.
 *
 * The grammar cannot parse English, so AC-F4-2's "a verb phrase with an object" is
 * checked as a declared verb list (F-21): a capitalised noun phrase such as
 * "Database migration and index cleanup" is refused, and a legitimately
 * capitalised verb is accepted.
 */
const PHASE_TITLE_VERB_WORDS =
  "add adopt align allow apply assert bind bound bridge build capture check classify close compose connect consolidate contract convert correct create declare define delete deliver derive detect dispatch document enforce ensure establish expose extend extract finalize fix gate guard handle harden implement improve install instruct introduce keep land limit make map merge migrate mount move note open pin prove publish read record reconcile refactor release remove rename replace restrict resume retire review run scan set ship simplify split stage subscribe support swap synchronise synchronize test tighten trim uninstall update use validate verify watch wire write remediate";

export const PHASE_TITLE_VERBS: ReadonlySet<string> = new Set(PHASE_TITLE_VERB_WORDS.split(" "));

/**
 * The verb-phrase-with-an-object rule (Appendix C step 3, AC-F4-2, F-21).
 *
 * A title starts with a capitalised verb of the declared list and names its
 * object, so it carries at least two words and never starts with a determiner,
 * a lower-case word, a digit or a capitalised noun phrase. Shared by the
 * write-time invariant gate, `lint change` and the derived phase commit message.
 */
export const phaseTitleViolation = (title: string): string | undefined => {
  const words = title
    .trim()
    .split(/\s+/u)
    .filter((word) => word.length > 0);
  if (words.length < 2) return "a phase title is a verb phrase with an object";
  const first = words[0] ?? "";
  if (TITLE_DETERMINERS.has(first.toLowerCase())) {
    return "a phase title starts with its verb, not a determiner";
  }
  if (/^[a-z]/u.test(first)) return "a phase title starts with a capitalised verb";
  if (/^[0-9]/u.test(first)) return "a phase title starts with a verb";
  if (!PHASE_TITLE_VERBS.has(first.toLowerCase())) {
    // N-11: the list is declared where the refusal points, and the rule is
    // stated as the first-word filter it is.
    return `a phase title's first word must be a declared verb (a first-word filter): ${[...PHASE_TITLE_VERBS].sort().join(", ")}`;
  }
  return undefined;
};

/** The injected YAML result: the parsed value, or a typed refusal. */
export type ContractYamlParse =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly reason: "parse" | "duplicate-key"; readonly field?: string };

/** The injected YAML port. The pure domain performs no parse of its own. */
export type ContractYamlPort = {
  readonly parse: (text: string) => ContractYamlParse;
};

/** The parse options the header's milestone rule needs (AC-F1-1, DEC-21). */
export type ContractParseOptions = {
  readonly milestone?: ContractMilestoneExpectation;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOneLineString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && !value.includes("\n");

const invalid = (field: string, detail: string): ContractFailure => ({
  code: "change.schema.invalid",
  field,
  detail,
});

const refUnresolved = (field: string, detail: string): ContractFailure => ({
  code: "change.ref.unresolved",
  field,
  detail,
});

type ContractValidator = ReturnType<typeof createValidator>;

type ValidatorMethod = {
  readonly failures: ContractFailure[];
  fail: (field: string, detail: string) => undefined;
  object: (
    value: unknown,
    field: string,
    required: readonly string[],
    optional?: readonly string[],
  ) => Record<string, unknown> | undefined;
  line: (value: unknown, field: string) => string | undefined;
  trimmedLine: (value: unknown, field: string) => string | undefined;
  text: (value: unknown, field: string) => string | undefined;
  lines: (value: unknown, field: string, minItems?: number) => readonly string[] | undefined;
  list: (value: unknown, field: string) => readonly unknown[] | undefined;
  oneOf: <T extends string>(value: unknown, field: string, allowed: readonly T[]) => T | undefined;
  boolean: (value: unknown, field: string) => boolean | undefined;
  integer: (value: unknown, field: string, min: number) => number | undefined;
  paths: (value: unknown, field: string) => readonly ContractPath[] | undefined;
  commandSpec: (value: unknown, field: string) => ContractCommandSpec | undefined;
  commandSlot: (value: unknown, field: string) => ContractCommandSlot | undefined;
  commandSlots: (value: unknown, field: string) => readonly ContractCommandSlot[] | undefined;
};

/** A collecting validator: every violation is recorded, never the first only. */
const createValidator = (): ValidatorMethod => {
  const failures: ContractFailure[] = [];

  const fail = (field: string, detail: string): undefined => {
    failures.push(invalid(field, detail));
    return undefined;
  };

  const object = (
    value: unknown,
    field: string,
    required: readonly string[],
    optional: readonly string[] = [],
  ): Record<string, unknown> | undefined => {
    if (!isRecord(value)) return fail(field, "expected an object");
    const allowed = new Set([...required, ...optional]);
    for (const key of Object.keys(value)) {
      if (!allowed.has(key)) {
        failures.push(
          invalid(
            `${field}.${key}`,
            `undeclared field ${key}; accepted keys: ${[...allowed].join(", ")}`,
          ),
        );
      }
    }
    for (const key of required) {
      if (!(key in value)) failures.push(invalid(`${field}.${key}`, "missing required field"));
    }
    return value;
  };

  const line = (value: unknown, field: string): string | undefined => {
    if (!isOneLineString(value)) {
      return fail(
        field,
        typeof value !== "string"
          ? "expected a string"
          : value.length === 0
            ? "expected a non-empty string"
            : "a one-line field carries a newline",
      );
    }
    return value;
  };

  const trimmedLine = (value: unknown, field: string): string | undefined => {
    if (typeof value !== "string") return fail(field, "expected a string");
    if (value.length === 0) return fail(field, "expected a non-empty string");
    if (value.includes("\n") || value.includes("\r")) {
      return fail(field, "a one-line field carries a newline");
    }
    if (value.trim().length === 0) return fail(field, "expected a non-whitespace character");
    if (value !== value.trim()) {
      return fail(field, "leading or trailing whitespace is not allowed");
    }
    return value;
  };

  const text = (value: unknown, field: string): string | undefined => {
    if (typeof value !== "string" || value.length === 0) {
      return fail(field, "expected a non-empty string");
    }
    return value;
  };

  const lines = (value: unknown, field: string, minItems = 0): readonly string[] | undefined => {
    if (!Array.isArray(value)) return fail(field, "expected a list");
    if (value.length < minItems) {
      return fail(field, `expected at least ${String(minItems)} item(s)`);
    }
    const result: string[] = [];
    for (const [index, item] of value.entries()) {
      const parsed = line(item, `${field}[${String(index)}]`);
      if (parsed === undefined) return undefined;
      result.push(parsed);
    }
    return result;
  };

  const list = (value: unknown, field: string): readonly unknown[] | undefined => {
    if (!Array.isArray(value)) return fail(field, "expected a list");
    return value;
  };

  const oneOf = <T extends string>(
    value: unknown,
    field: string,
    allowed: readonly T[],
  ): T | undefined => {
    if (typeof value !== "string" || !allowed.includes(value as T)) {
      return fail(field, `expected one of ${allowed.join(", ")}`);
    }
    return value as T;
  };

  const boolean = (value: unknown, field: string): boolean | undefined => {
    if (typeof value !== "boolean") return fail(field, "expected a boolean");
    return value;
  };

  const integer = (value: unknown, field: string, min: number): number | undefined => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
      return fail(field, `expected an integer >= ${String(min)}`);
    }
    return value;
  };

  const paths = (value: unknown, field: string): readonly ContractPath[] | undefined => {
    const items = list(value, field);
    if (items === undefined) return undefined;
    const result: ContractPath[] = [];
    for (const [index, item] of items.entries()) {
      const itemField = `${field}[${String(index)}]`;
      if (typeof item === "string") {
        const path = line(item, itemField);
        if (path === undefined) return undefined;
        result.push({ path, access: CONTRACT_DEFAULT_ACCESS, edit: CONTRACT_DEFAULT_EDIT });
        continue;
      }
      const record = object(item, itemField, ["path"], ["access", "edit", "lock", "lockReason"]);
      if (record === undefined) return undefined;
      const path = line(record.path, `${itemField}.path`);
      if (path === undefined) return undefined;
      let access: ContractAccess = CONTRACT_DEFAULT_ACCESS;
      if ("access" in record) {
        const declared = oneOf(record.access, `${itemField}.access`, CONTRACT_ACCESS_VALUES);
        if (declared === undefined) return undefined;
        if (declared === CONTRACT_DEFAULT_ACCESS) {
          return fail(
            `${itemField}.access`,
            "a redundant default; a bare path already means write",
          );
        }
        access = declared;
      }
      let edit: ContractEdit = CONTRACT_DEFAULT_EDIT;
      if ("edit" in record) {
        const declared = oneOf(record.edit, `${itemField}.edit`, CONTRACT_EDIT_VALUES);
        if (declared === undefined) return undefined;
        if (declared === CONTRACT_DEFAULT_EDIT) {
          return fail(`${itemField}.edit`, "a redundant default; a bare path already means modify");
        }
        edit = declared;
      }
      let lock: ContractPathLock | undefined;
      if ("lock" in record) {
        const declared = oneOf(record.lock, `${itemField}.lock`, CONTRACT_PATH_LOCK_VALUES);
        if (declared === undefined) return undefined;
        lock = declared;
      }
      let lockReason: string | undefined;
      if ("lockReason" in record) {
        const raw = record.lockReason;
        if (
          typeof raw !== "string" ||
          raw.length === 0 ||
          raw.includes("\n") ||
          raw.includes("\r") ||
          raw.trim().length === 0
        ) {
          return fail(`${itemField}.lockReason`, "expected a non-empty single-line reason");
        }
        lockReason = raw;
      }
      if (lock !== undefined && lockReason === undefined) {
        return fail(`${itemField}.lockReason`, "a lock escalation requires a non-empty lockReason");
      }
      if (lock === undefined && lockReason !== undefined) {
        return fail(`${itemField}.lockReason`, "lockReason requires lock: hard");
      }
      result.push({
        path,
        access,
        edit,
        ...(lock === undefined ? {} : { lock }),
        ...(lockReason === undefined ? {} : { lockReason }),
      });
    }
    return result;
  };

  const commandSpec = (value: unknown, field: string): ContractCommandSpec | undefined => {
    const record = object(
      value,
      field,
      ["argv", "cwd", "origin"],
      ["expect", "mirrors", "timeoutMs"],
    );
    if (record === undefined) return undefined;
    if (!Array.isArray(record.argv) || record.argv.length === 0) {
      return fail(`${field}.argv`, "expected a non-empty argument vector");
    }
    const argv: string[] = [];
    for (const [index, item] of record.argv.entries()) {
      const arg = line(item, `${field}.argv[${String(index)}]`);
      if (arg === undefined) return undefined;
      argv.push(arg);
    }
    const cwd = line(record.cwd, `${field}.cwd`);
    if (cwd === undefined) return undefined;
    const origin = oneOf(record.origin, `${field}.origin`, CONTRACT_COMMAND_ORIGINS);
    if (origin === undefined) return undefined;
    let expect: { readonly exit: number } | undefined;
    if ("expect" in record) {
      const inside = object(record.expect, `${field}.expect`, [], ["exit"]);
      if (inside === undefined) return undefined;
      if ("exit" in inside) {
        const exit = integer(inside.exit, `${field}.expect.exit`, 0);
        if (exit === undefined) return undefined;
        expect = { exit };
      }
    }
    let mirrors: string | undefined;
    if ("mirrors" in record) {
      mirrors = line(record.mirrors, `${field}.mirrors`);
      if (mirrors === undefined) return undefined;
    }
    let timeoutMs: number | undefined;
    if ("timeoutMs" in record) {
      const declared = record.timeoutMs;
      if (
        typeof declared !== "number" ||
        !Number.isInteger(declared) ||
        declared < 1 ||
        declared > CONTRACT_COMMAND_TIMEOUT_MS_MAX
      ) {
        return fail(
          `${field}.timeoutMs`,
          `expected a positive integer in 1..${String(CONTRACT_COMMAND_TIMEOUT_MS_MAX)}`,
        );
      }
      timeoutMs = declared;
    }
    return {
      argv,
      cwd,
      origin: origin as ContractCommandOrigin,
      ...(expect ? { expect } : {}),
      ...(mirrors === undefined ? {} : { mirrors }),
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    };
  };

  const commandSlot = (value: unknown, field: string): ContractCommandSlot | undefined => {
    if (typeof value === "string") {
      const name = line(value, field);
      return name === undefined ? undefined : { kind: "gate", name };
    }
    if (!isRecord(value)) return fail(field, "expected a command, a citation or a gate name");
    if ("cite" in value) {
      const record = object(value, field, ["cite"]);
      if (record === undefined) return undefined;
      const name = line(record.cite, `${field}.cite`);
      return name === undefined ? undefined : { kind: "cite", name };
    }
    if ("gate" in value) {
      const record = object(value, field, ["gate"]);
      if (record === undefined) return undefined;
      const name = line(record.gate, `${field}.gate`);
      return name === undefined ? undefined : { kind: "gate", name };
    }
    const spec = commandSpec(value, field);
    return spec === undefined ? undefined : { kind: "spec", spec };
  };

  const commandSlots = (
    value: unknown,
    field: string,
  ): readonly ContractCommandSlot[] | undefined => {
    const items = list(value, field);
    if (items === undefined) return undefined;
    const result: ContractCommandSlot[] = [];
    for (const [index, item] of items.entries()) {
      const slot = commandSlot(item, `${field}[${String(index)}]`);
      if (slot === undefined) return undefined;
      result.push(slot);
    }
    return result;
  };

  return {
    failures,
    fail,
    object,
    line,
    trimmedLine,
    text,
    lines,
    list,
    oneOf,
    boolean,
    integer,
    paths,
    commandSpec,
    commandSlot,
    commandSlots,
  };
};

const parsePath = (record: Record<string, unknown>): ContractPath => {
  const lock = record.lock === "hard" ? "hard" : undefined;
  const lockReason =
    lock !== undefined &&
    typeof record.lockReason === "string" &&
    record.lockReason.trim().length > 0
      ? record.lockReason
      : undefined;
  return {
    path: String(record.path),
    access: record.access as ContractAccess,
    edit: record.edit as ContractEdit,
    ...(lock === undefined ? {} : { lock }),
    ...(lockReason === undefined ? {} : { lockReason }),
  };
};

/**
 * Validate the milestone header against the injected tracker/pm-notes expectation.
 *
 * S-2 (DEC-21, AC-F1-1): the expectation is a fact the write, the lint and the
 * conversion resolve from a source that was read. `undefined` is the unread
 * source and applies no rule; `{required: false}` is a source that was read and
 * carries no milestone, so the header's `none` is its exemption; a `none`
 * header under `{required: true}` is therefore a real disagreement with a
 * milestone the source named, and the refusal states the fact that was read.
 * The literal is never read here as a milestone title.
 */
const validateMilestone = (
  record: Record<string, unknown>,
  expectation: ContractMilestoneExpectation | undefined,
  validator: ContractValidator,
): string | undefined => {
  const declared = record.milestone;
  // A read carries no ticket expectation: it accepts the declared milestone and
  // imposes no tracker rule (F-5). Only a write and the lint carry the rule.
  if (expectation === undefined) {
    return declared === undefined ? undefined : validator.line(declared, "milestone");
  }
  if (expectation.required) {
    if (declared === undefined) {
      validator.failures.push(
        invalid("milestone", "the ticket carries a milestone; the header must name it"),
      );
      return undefined;
    }
    const value = validator.line(declared, "milestone");
    if (value === undefined) return undefined;
    if (value === CONTRACT_MILESTONE_NONE) {
      validator.failures.push(
        invalid("milestone", "the `none` exemption applies only when the ticket carries none"),
      );
      return undefined;
    }
    if (expectation.expected !== undefined && value !== expectation.expected) {
      validator.failures.push(
        invalid("milestone", "the milestone is not the tracker milestone title verbatim"),
      );
      return undefined;
    }
    return value;
  }
  if (declared === undefined) return undefined;
  const value = validator.line(declared, "milestone");
  if (value === undefined) return undefined;
  if (value !== CONTRACT_MILESTONE_NONE) {
    validator.failures.push(
      invalid("milestone", "the ticket carries no milestone; only the `none` exemption is allowed"),
    );
    return undefined;
  }
  return value;
};

/** A one-line header value bounded in UTF-16 code units (GH-496). */
const boundedLine = (
  value: unknown,
  field: string,
  max: number,
  validator: ContractValidator,
): string | undefined => {
  const text = validator.line(value, field);
  if (text === undefined) return undefined;
  if (text.length > max) {
    return validator.fail(field, `at most ${String(max)} UTF-16 code units`);
  }
  return text;
};

/** A non-empty text header value bounded in UTF-16 code units (GH-496). */
const boundedText = (
  value: unknown,
  field: string,
  max: number,
  validator: ContractValidator,
): string | undefined => {
  const text = validator.text(value, field);
  if (text === undefined) return undefined;
  if (text.length > max) {
    return validator.fail(field, `at most ${String(max)} UTF-16 code units`);
  }
  return text;
};

/** Parse the optional `deliveryRequest` header pair (GH-496). */
const parseDeliveryRequest = (
  record: Record<string, unknown>,
  validator: ContractValidator,
): ContractDeliveryRequest | undefined => {
  if (!("deliveryRequest" in record)) return undefined;
  const deliveryRequest = validator.object(
    record.deliveryRequest,
    "deliveryRequest",
    ["title", "description"],
    ["closes"],
  );
  if (deliveryRequest === undefined) return undefined;
  const title = boundedLine(
    deliveryRequest.title,
    "deliveryRequest.title",
    CONTRACT_DELIVERY_TITLE_MAX,
    validator,
  );
  const description = boundedText(
    deliveryRequest.description,
    "deliveryRequest.description",
    CONTRACT_DELIVERY_TEXT_MAX,
    validator,
  );
  let closes: boolean | undefined;
  if (deliveryRequest.closes !== undefined) {
    if (typeof deliveryRequest.closes !== "boolean") {
      validator.failures.push(invalid("deliveryRequest.closes", "must be a boolean"));
    } else if (deliveryRequest.closes) {
      closes = true;
    }
  }
  if (title === undefined || description === undefined) return undefined;
  return {
    title,
    description,
    ...(closes === undefined ? {} : { closes }),
  };
};

/** Parse the optional `squash` landing pair (GH-496). */
const parseSquash = (
  record: Record<string, unknown>,
  validator: ContractValidator,
): ContractSquash | undefined => {
  if (!("squash" in record)) return undefined;
  const squash = validator.object(record.squash, "squash", ["commitTitle", "commitMessage"]);
  if (squash === undefined) return undefined;
  const commitTitle = boundedLine(
    squash.commitTitle,
    "squash.commitTitle",
    CONTRACT_DELIVERY_TITLE_MAX,
    validator,
  );
  const commitMessage = boundedText(
    squash.commitMessage,
    "squash.commitMessage",
    CONTRACT_DELIVERY_TEXT_MAX,
    validator,
  );
  if (commitTitle === undefined || commitMessage === undefined) return undefined;
  return { commitTitle, commitMessage };
};

/** Reject a resolved document whose command citations do not bind (compact rule 3). */ const validateCommandBindings =
  (
    definitions: readonly ContractCommandDefinition[],
    slots: readonly ContractCommandSlot[],
    validator: ContractValidator,
    field: string,
  ): void => {
    const defined = new Set<string>();
    for (const [index, definition] of definitions.entries()) {
      if (defined.has(definition.name)) {
        validator.failures.push(
          invalid(`work.commands[${String(index)}].name`, "a command is defined twice"),
        );
      }
      defined.add(definition.name);
    }
    for (const [index, slot] of slots.entries()) {
      if (slot.kind === "cite" && !defined.has(slot.name)) {
        validator.failures.push(
          refUnresolved(`${field}[${String(index)}].cite`, "the citation resolves to nothing"),
        );
      }
    }
  };

/**
 * Parse and validate one stored contract. Returns the typed document or the
 * typed refusals; never a partial value and never a repaired one.
 */
export const parseContractDocument = (
  text: string,
  port: ContractYamlPort,
  options: ContractParseOptions = {},
): ContractParseResult => {
  const byteFailure = checkContractBytes(text);
  if (byteFailure !== undefined) return { ok: false, failures: [byteFailure] };

  const parsed = port.parse(text);
  if (!parsed.ok) {
    if (parsed.reason === "duplicate-key") {
      return {
        ok: false,
        failures: [
          invalid(parsed.field ?? "<document>", "a duplicate key is refused, never last-wins"),
        ],
      };
    }
    return {
      ok: false,
      failures: [invalid("<document>", "the document does not parse as YAML 1.2")],
    };
  }

  return parseContractValue(parsed.value, options);
};

/**
 * Validate an already-decoded contract value.
 *
 * The write path composes its next document as plain data and hands it here, so
 * the one parser is the only shape authority: a write never carries a second
 * schema of its own.
 */
export const parseContractValue = (
  value: unknown,
  options: ContractParseOptions = {},
): ContractParseResult => {
  const parsed = { ok: true as const, value };
  const validator = createValidator();
  const root = validator.object(
    parsed.value,
    "<document>",
    [...CONTRACT_REQUIRED_HEADER_KEYS, ...CONTRACT_SECTIONS],
    ["changeType", "deliveryRequest", "squash", "milestone", "notes"],
  );
  if (root === undefined) return { ok: false, failures: validator.failures };

  const schemaVersion = validator.line(root.schemaVersion, "schemaVersion");
  if (schemaVersion !== undefined && schemaVersion !== CONTRACT_SCHEMA_ID) {
    validator.failures.push(invalid("schemaVersion", `expected ${CONTRACT_SCHEMA_ID}`));
  }
  const changeRef = validator.line(root.changeRef, "changeRef");
  const revision = validator.integer(root.revision, "revision", 1);
  const generatedBy = validator.line(root.generatedBy, "generatedBy");
  const title = validator.line(root.title, "title");
  const kind = validator.oneOf<ContractKind>(root.kind, "kind", CONTRACT_KINDS);
  const changeType =
    "changeType" in root
      ? validator.oneOf<ContractChangeType>(root.changeType, "changeType", COMMIT_TYPES)
      : undefined;
  const deliveryRequest = parseDeliveryRequest(root, validator);
  const squash = parseSquash(root, validator);
  // The dependency pair the schema declares: deliveryRequest requires
  // changeType, squash requires deliveryRequest (GH-496).
  if (deliveryRequest !== undefined && changeType === undefined) {
    validator.failures.push(invalid("changeType", "deliveryRequest requires changeType"));
  }
  if (squash !== undefined && deliveryRequest === undefined) {
    validator.failures.push(invalid("squash", "squash requires deliveryRequest"));
  }
  const milestone = validateMilestone(root, options.milestone, validator);

  const goal = parseGoal(root.goal, validator);
  const criteria = parseCriteria(root.criteria, validator);
  const facts = parseFacts(root.facts, validator);
  const decisions = parseDecisions(root.decisions, validator);
  const proofs = parseProofs(root.proofs, validator);
  const work = parseWork(root.work, validator);
  const flags = parseFlags(root.flags, validator);
  const notes = parseNotes(root.notes, validator);

  // A behavior change always names a document; a fix may name none (AC-F1-5).
  if (kind === "behavior-change" && goal !== undefined && goal.docs === "none") {
    validator.failures.push(
      invalid(
        "goal.docs",
        "a behavior change always names the current-truth document it reconciles",
      ),
    );
  }

  if (work !== undefined) {
    const slots: ContractCommandSlot[] = [];
    for (const phase of work.phases) {
      slots.push(...phase.verify);
      for (const step of phase.steps) slots.push(...step.verify);
    }
    if (proofs !== undefined) {
      for (const obligation of proofs.obligations) {
        if (obligation.command !== undefined) slots.push(obligation.command);
      }
    }
    validateCommandBindings(work.commands ?? [], slots, validator, "verify");
  }

  if (validator.failures.length > 0) return { ok: false, failures: validator.failures };
  if (
    schemaVersion === undefined ||
    changeRef === undefined ||
    revision === undefined ||
    generatedBy === undefined ||
    title === undefined ||
    kind === undefined ||
    goal === undefined ||
    criteria === undefined ||
    facts === undefined ||
    decisions === undefined ||
    proofs === undefined ||
    work === undefined ||
    flags === undefined
  ) {
    return { ok: false, failures: [invalid("<document>", "the document is incomplete")] };
  }

  return {
    ok: true,
    document: {
      schemaVersion: CONTRACT_SCHEMA_ID,
      changeRef,
      revision,
      generatedBy,
      title,
      kind,
      ...(changeType === undefined ? {} : { changeType }),
      ...(deliveryRequest === undefined ? {} : { deliveryRequest }),
      ...(squash === undefined ? {} : { squash }),
      ...(milestone === undefined ? {} : { milestone }),
      goal,
      criteria,
      facts,
      decisions,
      proofs,
      work,
      flags,
      ...(notes === undefined ? {} : { notes }),
    },
  };
};

const parseGoal = (value: unknown, validator: ContractValidator): ContractGoal | undefined => {
  const goal = validator.object(value, "goal", ["statement", "docs", "scope", "nonGoals"]);
  if (goal === undefined) return undefined;
  const statement = validator.line(goal.statement, "goal.statement");
  let docs: readonly string[] | "none" | undefined;
  if (goal.docs === CONTRACT_MILESTONE_NONE) {
    docs = "none";
  } else {
    docs = validator.lines(goal.docs, "goal.docs", 1);
  }
  const scope = validator.object(goal.scope, "goal.scope", ["in"], ["interfaces"]);
  let scopeIn: readonly string[] | undefined;
  const interfaces: ContractInterfaceItem[] = [];
  if (scope !== undefined) {
    scopeIn = validator.lines(scope.in, "goal.scope.in", 1);
    if ("interfaces" in scope) {
      const items = validator.list(scope.interfaces, "goal.scope.interfaces");
      if (items !== undefined) {
        for (const [index, item] of items.entries()) {
          const field = `goal.scope.interfaces[${String(index)}]`;
          const record = validator.object(item, field, ["id", "surface", "impact", "contract"]);
          if (record === undefined) continue;
          const id = validator.line(record.id, `${field}.id`);
          const surface = validator.line(record.surface, `${field}.surface`);
          const impact = validator.oneOf(record.impact, `${field}.impact`, [
            "added",
            "modified",
            "removed",
          ] as const);
          const contract = validator.line(record.contract, `${field}.contract`);
          if (id && surface && impact && contract)
            interfaces.push({ id, surface, impact, contract });
        }
      }
    }
  }
  const nonGoalItems = validator.list(goal.nonGoals, "goal.nonGoals");
  const nonGoals: ContractNonGoal[] = [];
  if (nonGoalItems !== undefined) {
    for (const [index, item] of nonGoalItems.entries()) {
      const field = `goal.nonGoals[${String(index)}]`;
      const record = validator.object(item, field, ["id", "statement"]);
      if (record === undefined) continue;
      const id = validator.line(record.id, `${field}.id`);
      const text = validator.line(record.statement, `${field}.statement`);
      if (id && text) nonGoals.push({ id, statement: text });
    }
  }
  if (statement === undefined || docs === undefined || scopeIn === undefined) return undefined;
  return { statement, docs, scope: { in: scopeIn, interfaces }, nonGoals };
};

const parseCriteria = (
  value: unknown,
  validator: ContractValidator,
): readonly ContractCriterion[] | undefined => {
  const items = validator.list(value, "criteria");
  if (items === undefined) return undefined;
  if (items.length === 0) {
    validator.failures.push(invalid("criteria", "a contract declares at least one criterion"));
    return undefined;
  }
  const result: ContractCriterion[] = [];
  for (const [index, item] of items.entries()) {
    const field = `criteria[${String(index)}]`;
    const record = validator.object(item, field, ["id", "type", "statement"], ["vectors"]);
    if (record === undefined) continue;
    const id = validator.line(record.id, `${field}.id`);
    const type = validator.oneOf(record.type, `${field}.type`, [
      "example",
      "property",
      "table",
    ] as const);
    const statement = validator.line(record.statement, `${field}.statement`);
    let vectors: ContractCriterionVector[] | undefined;
    if ("vectors" in record) {
      const vectorItems = validator.list(record.vectors, `${field}.vectors`);
      if (vectorItems !== undefined) {
        vectors = [];
        for (const [vectorIndex, vector] of vectorItems.entries()) {
          const vectorField = `${field}.vectors[${String(vectorIndex)}]`;
          const vectorRecord = validator.object(vector, vectorField, ["input", "expected"]);
          if (vectorRecord === undefined) continue;
          const input = validator.line(vectorRecord.input, `${vectorField}.input`);
          const expected = validator.line(vectorRecord.expected, `${vectorField}.expected`);
          if (input && expected) vectors.push({ input, expected });
        }
      }
    }
    if (id && type && statement) {
      result.push({ id, type, statement, ...(vectors === undefined ? {} : { vectors }) });
    }
  }
  return result;
};

const parseFacts = (
  value: unknown,
  validator: ContractValidator,
): readonly ContractFact[] | undefined => {
  const items = validator.list(value, "facts");
  if (items === undefined) return undefined;
  const result: ContractFact[] = [];
  for (const [index, item] of items.entries()) {
    const field = `facts[${String(index)}]`;
    const record = validator.object(item, field, ["id", "statement", "check"]);
    if (record === undefined) continue;
    const id = validator.line(record.id, `${field}.id`);
    const statement = validator.line(record.statement, `${field}.statement`);
    const check = validator.object(record.check, `${field}.check`, ["kind", "target", "observed"]);
    let parsedCheck: ContractFact["check"] | undefined;
    if (check !== undefined) {
      const checkKind = validator.oneOf(
        check.kind,
        `${field}.check.kind`,
        CONTRACT_FACT_CHECK_KINDS,
      );
      let target: string | readonly string[] | undefined;
      if (Array.isArray(check.target)) {
        target = validator.lines(check.target, `${field}.check.target`, 1);
      } else {
        target = validator.line(check.target, `${field}.check.target`);
      }
      const observed = validator.line(check.observed, `${field}.check.observed`);
      if (checkKind && target && observed) parsedCheck = { kind: checkKind, target, observed };
    }
    if (id && statement && parsedCheck) result.push({ id, statement, check: parsedCheck });
  }
  return result;
};

const parseDecisions = (
  value: unknown,
  validator: ContractValidator,
): ContractDocument["decisions"] | undefined => {
  const decisions = validator.object(value, "decisions", ["taken", "openQuestions"]);
  if (decisions === undefined) return undefined;
  const takenItems = validator.list(decisions.taken, "decisions.taken");
  const questionItems = validator.list(decisions.openQuestions, "decisions.openQuestions");
  const taken: ContractDocument["decisions"]["taken"][number][] = [];
  const openQuestions: ContractOpenQuestion[] = [];
  if (takenItems !== undefined) {
    for (const [index, item] of takenItems.entries()) {
      const field = `decisions.taken[${String(index)}]`;
      const record = validator.object(
        item,
        field,
        ["id", "question", "choice", "why", "consequences", "status"],
        ["record"],
      );
      if (record === undefined) continue;
      const id = validator.line(record.id, `${field}.id`);
      const question = validator.line(record.question, `${field}.question`);
      const choice = validator.line(record.choice, `${field}.choice`);
      const why = validator.line(record.why, `${field}.why`);
      const consequences = validator.lines(record.consequences, `${field}.consequences`);
      const status = validator.oneOf(record.status, `${field}.status`, [
        "accepted",
        "superseded",
      ] as const);
      let decisionRecord: string | undefined;
      if ("record" in record) {
        decisionRecord = validator.line(record.record, `${field}.record`);
      }
      if (id && question && choice && why && consequences && status) {
        taken.push({
          id,
          question,
          choice,
          why,
          consequences,
          status,
          ...(decisionRecord === undefined ? {} : { record: decisionRecord }),
        });
      }
    }
  }
  if (questionItems !== undefined) {
    for (const [index, item] of questionItems.entries()) {
      const field = `decisions.openQuestions[${String(index)}]`;
      const record = validator.object(item, field, ["id", "question", "default"], ["answer"]);
      if (record === undefined) continue;
      const id = validator.line(record.id, `${field}.id`);
      const question = validator.line(record.question, `${field}.question`);
      const fallback = validator.line(record.default, `${field}.default`);
      let answer: string | undefined;
      if ("answer" in record) answer = validator.line(record.answer, `${field}.answer`);
      if (id && question && fallback) {
        openQuestions.push({
          id,
          question,
          default: fallback,
          ...(answer === undefined ? {} : { answer }),
        });
      }
    }
  }
  return { taken, openQuestions };
};

const parseProofs = (
  value: unknown,
  validator: ContractValidator,
): ContractDocument["proofs"] | undefined => {
  const proofs = validator.object(value, "proofs", ["obligations", "tests"]);
  if (proofs === undefined) return undefined;
  const obligationItems = validator.list(proofs.obligations, "proofs.obligations");
  const testItems = validator.list(proofs.tests, "proofs.tests");
  const obligations: ContractProofObligation[] = [];
  const tests: ContractProofTest[] = [];
  if (obligationItems !== undefined) {
    const obligationFields = [
      "id",
      "criterion",
      "establishes",
      "observable",
      "predicate",
      "method",
      "notProven",
      "test",
      "command",
      "expectedOnBase",
      "requiredForMerge",
      "addedBy",
    ] as const;
    for (const [index, item] of obligationItems.entries()) {
      const field = `proofs.obligations[${String(index)}]`;
      const record = validator.object(item, field, [], obligationFields);
      if (record === undefined) continue;
      // AC-01: the obligation guard is the one authority for required, non-empty
      // proof fields and a method-matching slot; it names field and identifier.
      const guardIssues = obligationGuardIssues(item, field);
      if (guardIssues.length > 0) {
        validator.failures.push(...guardIssues);
        continue;
      }
      const id = validator.line(record.id, `${field}.id`);
      const criterion = validator.line(record.criterion, `${field}.criterion`);
      const establishes = validator.line(record.establishes, `${field}.establishes`);
      const observable = validator.line(record.observable, `${field}.observable`);
      const predicate = validator.line(record.predicate, `${field}.predicate`);
      const method = validator.oneOf(record.method, `${field}.method`, [
        "test",
        "command",
        "manual",
      ] as const);
      const notProven = validator.line(record.notProven, `${field}.notProven`);
      const expectedOnBase = validator.oneOf(record.expectedOnBase, `${field}.expectedOnBase`, [
        "red",
        "green",
        "unknown",
      ] as const);
      const requiredForMerge = validator.boolean(
        record.requiredForMerge,
        `${field}.requiredForMerge`,
      );
      let test: string | undefined;
      if ("test" in record) test = validator.line(record.test, `${field}.test`);
      let command: ContractCommandSlot | undefined;
      if ("command" in record) command = validator.commandSlot(record.command, `${field}.command`);
      let addedBy: ContractFlag | undefined;
      if ("addedBy" in record) {
        addedBy = validator.oneOf<ContractFlag>(record.addedBy, `${field}.addedBy`, CONTRACT_FLAGS);
      }
      if (
        id &&
        criterion &&
        establishes &&
        observable &&
        predicate &&
        method &&
        notProven &&
        expectedOnBase !== undefined &&
        requiredForMerge !== undefined
      ) {
        obligations.push({
          id,
          criterion,
          establishes,
          observable,
          predicate,
          method,
          notProven,
          expectedOnBase,
          requiredForMerge,
          ...(test === undefined ? {} : { test }),
          ...(command === undefined ? {} : { command }),
          ...(addedBy === undefined ? {} : { addedBy }),
        });
      }
    }
  }
  if (testItems !== undefined) {
    for (const [index, item] of testItems.entries()) {
      const field = `proofs.tests[${String(index)}]`;
      const record = validator.object(item, field, ["id", "path", "case"], ["suiteId"]);
      if (record === undefined) continue;
      const id = validator.line(record.id, `${field}.id`);
      const path = validator.line(record.path, `${field}.path`);
      const testCase = validator.line(record.case, `${field}.case`);
      let suiteId: string | undefined;
      if ("suiteId" in record) suiteId = validator.line(record.suiteId, `${field}.suiteId`);
      if (id && path && testCase) {
        tests.push({ id, path, case: testCase, ...(suiteId === undefined ? {} : { suiteId }) });
      }
    }
  }
  return { obligations, tests };
};

const parseContextFor = (
  value: unknown,
  field: string,
  validator: ContractValidator,
): ContractContextFor | undefined => {
  const record = validator.object(value, field, [], [...CONTEXT_BUNDLE_ROLES]);
  if (record === undefined) return undefined;
  const addOn: Record<string, ContractContextForRole> = {};
  for (const role of CONTEXT_BUNDLE_ROLES) {
    if (!(role in record)) continue;
    const roleField = `${field}.${role}`;
    const roleRecord = validator.object(
      record[role],
      roleField,
      [],
      [...CONTEXT_BUNDLE_CONTEXT_FOR_KEYS],
    );
    if (roleRecord === undefined) continue;
    const sectionsOf = (key: "include" | "exclude"): readonly string[] | undefined => {
      if (!(key in roleRecord)) return undefined;
      const items = validator.lines(roleRecord[key], `${roleField}.${key}`);
      if (items === undefined) return undefined;
      const invalidSection = items.find(
        (item) => !(CONTEXT_BUNDLE_SECTION_ORDER as readonly string[]).includes(item),
      );
      if (invalidSection !== undefined) {
        return validator.fail(
          `${roleField}.${key}`,
          `the section ${invalidSection} is not a declared bundle section`,
        );
      }
      return items;
    };
    const include = sectionsOf("include");
    const exclude = sectionsOf("exclude");
    addOn[role] = {
      ...(include === undefined ? {} : { include: include as readonly ContextBundleSection[] }),
      ...(exclude === undefined ? {} : { exclude: exclude as readonly ContextBundleSection[] }),
    };
  }
  return addOn as ContractContextFor;
};

const parseWork = (
  value: unknown,
  validator: ContractValidator,
): ContractDocument["work"] | undefined => {
  const work = validator.object(
    value,
    "work",
    ["phases"],
    ["commands", "impactAnswers", "staticChecks"],
  );
  if (work === undefined) return undefined;
  let staticChecks: readonly DeliveryStaticCheckId[] | undefined;
  if ("staticChecks" in work) {
    const parsed = parseStaticCheckCitations(work.staticChecks, "work.staticChecks");
    if (parsed.ok) staticChecks = parsed.ids;
    else validator.failures.push(...parsed.failures);
  }
  const commands: ContractCommandDefinition[] = [];
  if ("commands" in work) {
    const items = validator.list(work.commands, "work.commands");
    if (items !== undefined) {
      for (const [index, item] of items.entries()) {
        const field = `work.commands[${String(index)}]`;
        const record = validator.object(item, field, ["name", "spec"]);
        if (record === undefined) continue;
        const name = validator.line(record.name, `${field}.name`);
        const spec = validator.commandSpec(record.spec, `${field}.spec`);
        if (name && spec) commands.push({ name, spec });
      }
    }
  }
  const impactAnswers: ContractImpactAnswer[] = [];
  if ("impactAnswers" in work) {
    const items = validator.list(work.impactAnswers, "work.impactAnswers");
    if (items !== undefined) {
      for (const [index, item] of items.entries()) {
        const field = `work.impactAnswers[${String(index)}]`;
        const record = validator.object(item, field, ["path", "reason"]);
        if (record === undefined) continue;
        const path = validator.line(record.path, `${field}.path`);
        const reason = validator.trimmedLine(record.reason, `${field}.reason`);
        if (path && reason) impactAnswers.push({ path, reason });
      }
    }
  }
  const phaseItems = validator.list(work.phases, "work.phases");
  if (phaseItems === undefined) return undefined;
  if (phaseItems.length === 0) {
    validator.failures.push(invalid("work.phases", "a contract declares at least one phase"));
    return undefined;
  }
  if (phaseItems.length > 64) {
    validator.failures.push(invalid("work.phases", "at most 64 phases are declared"));
    return undefined;
  }
  const phases: ContractWorkPhase[] = [];
  for (const [index, item] of phaseItems.entries()) {
    const field = `work.phases[${String(index)}]`;
    const record = validator.object(
      item,
      field,
      ["id", "title", "goal", "criteria", "paths", "steps", "verify", "dependsOn", "handover"],
      ["executor", "contextFor"],
    );
    if (record === undefined) continue;
    const id = validator.line(record.id, `${field}.id`);
    const title = validator.line(record.title, `${field}.title`);
    const goal = validator.line(record.goal, `${field}.goal`);
    const criteria = validator.lines(record.criteria, `${field}.criteria`, 1);
    const paths = validator.paths(record.paths, `${field}.paths`);
    const verify = validator.commandSlots(record.verify, `${field}.verify`);
    const dependsOn = validator.lines(record.dependsOn, `${field}.dependsOn`);
    const handover = validator.object(record.handover, `${field}.handover`, [
      "required",
      "nextInputs",
    ]);
    let handsOver: ContractWorkPhase["handsOver"] | undefined;
    if (handover !== undefined) {
      const required = validator.boolean(handover.required, `${field}.handover.required`);
      const nextInputs = validator.lines(handover.nextInputs, `${field}.handover.nextInputs`);
      if (required !== undefined && nextInputs !== undefined) handsOver = { required, nextInputs };
    }
    let executor: ContractExecutor | undefined;
    if ("executor" in record) {
      executor = validator.oneOf<ContractExecutor>(
        record.executor,
        `${field}.executor`,
        CONTRACT_EXECUTORS,
      );
    }
    let contextFor: ContractContextFor | undefined;
    if ("contextFor" in record) {
      contextFor = parseContextFor(record.contextFor, `${field}.contextFor`, validator);
    }
    const stepItems = validator.list(record.steps, `${field}.steps`);
    const steps: ContractWorkStep[] = [];
    if (stepItems !== undefined) {
      for (const [stepIndex, step] of stepItems.entries()) {
        const stepField = `${field}.steps[${String(stepIndex)}]`;
        const stepRecord = validator.object(
          step,
          stepField,
          ["id", "action", "verify"],
          ["paths", "cites"],
        );
        if (stepRecord === undefined) continue;
        const stepId = validator.line(stepRecord.id, `${stepField}.id`);
        const action = validator.line(stepRecord.action, `${stepField}.action`);
        const stepVerify = validator.commandSlots(stepRecord.verify, `${stepField}.verify`);
        let stepPaths: readonly ContractPath[] | undefined;
        if ("paths" in stepRecord)
          stepPaths = validator.paths(stepRecord.paths, `${stepField}.paths`);
        let cites: readonly string[] | undefined;
        if ("cites" in stepRecord) cites = validator.lines(stepRecord.cites, `${stepField}.cites`);
        if (stepId && action && stepVerify) {
          steps.push({
            id: stepId,
            action,
            verify: stepVerify,
            ...(stepPaths === undefined ? {} : { paths: stepPaths }),
            ...(cites === undefined ? {} : { cites }),
          });
        }
      }
    }
    if (id && title && goal && criteria && paths && verify && dependsOn && handsOver) {
      phases.push({
        id,
        title,
        goal,
        criteria,
        paths,
        steps,
        verify,
        dependsOn,
        handsOver,
        ...(executor === undefined ? {} : { executor }),
        ...(contextFor === undefined ? {} : { contextFor }),
      });
    }
  }
  return {
    phases,
    ...(staticChecks === undefined ? {} : { staticChecks }),
    ...(commands.length === 0 ? {} : { commands }),
    ...(impactAnswers.length === 0 ? {} : { impactAnswers }),
  };
};

const parseFlags = (
  value: unknown,
  validator: ContractValidator,
): ContractDocument["flags"] | undefined => {
  const flags = validator.object(value, "flags", ["active", "removed", "risks"]);
  if (flags === undefined) return undefined;
  const activeItems = validator.list(flags.active, "flags.active");
  const removedItems = validator.list(flags.removed, "flags.removed");
  const riskItems = validator.list(flags.risks, "flags.risks");
  const active: ContractFlag[] = [];
  const removed: ContractRemovedFlag[] = [];
  const risks: ContractRisk[] = [];
  if (activeItems !== undefined) {
    for (const [index, item] of activeItems.entries()) {
      const flag = validator.oneOf<ContractFlag>(
        item,
        `flags.active[${String(index)}]`,
        CONTRACT_FLAGS,
      );
      if (flag !== undefined) active.push(flag);
    }
  }
  if (removedItems !== undefined) {
    for (const [index, item] of removedItems.entries()) {
      const field = `flags.removed[${String(index)}]`;
      const record = validator.object(item, field, ["flag", "reason"]);
      if (record === undefined) continue;
      const flag = validator.oneOf<ContractFlag>(record.flag, `${field}.flag`, CONTRACT_FLAGS);
      const reason = validator.line(record.reason, `${field}.reason`);
      if (flag && reason) removed.push({ flag, reason });
    }
  }
  if (riskItems !== undefined) {
    for (const [index, item] of riskItems.entries()) {
      const field = `flags.risks[${String(index)}]`;
      const record = validator.object(item, field, ["id", "statement", "mitigation"]);
      if (record === undefined) continue;
      const id = validator.line(record.id, `${field}.id`);
      const statement = validator.line(record.statement, `${field}.statement`);
      const mitigation = validator.line(record.mitigation, `${field}.mitigation`);
      if (id && statement && mitigation) risks.push({ id, statement, mitigation });
    }
  }
  return { active, removed, risks };
};

const parseNotes = (
  value: unknown,
  validator: ContractValidator,
): readonly ContractNote[] | undefined => {
  if (value === undefined) return undefined;
  const items = validator.list(value, "notes");
  if (items === undefined) return undefined;
  if (items.length > CONTRACT_MAX_NOTES) {
    validator.failures.push(
      invalid("notes", `at most ${String(CONTRACT_MAX_NOTES)} notes are declared`),
    );
    return undefined;
  }
  const notes: ContractNote[] = [];
  for (const [index, item] of items.entries()) {
    const field = `notes[${String(index)}]`;
    const record = validator.object(item, field, ["name", "text"], ["readBy", "archived"]);
    if (record === undefined) continue;
    const name = validator.line(record.name, `${field}.name`);
    const text = validator.text(record.text, `${field}.text`);
    const hasReadBy = "readBy" in record;
    const hasArchived = "archived" in record;
    if (hasReadBy === hasArchived) {
      validator.failures.push(
        invalid(field, "a note names its reader or is archived, never both and never neither"),
      );
      continue;
    }
    let readBy: readonly string[] | undefined;
    if (hasReadBy) readBy = validator.lines(record.readBy, `${field}.readBy`, 1);
    if (hasArchived && record.archived !== true) {
      validator.failures.push(invalid(`${field}.archived`, "expected true"));
      continue;
    }
    if (name && text) {
      notes.push({
        name,
        text,
        ...(readBy === undefined ? {} : { readBy }),
        ...(hasArchived ? { archived: true as const } : {}),
      });
    }
  }
  return notes;
};

/** Refuse a document over the 256 KiB cap, naming the size and the cap (AC-F1-3). */
export const checkContractBytes = (text: string): ContractFailure | undefined => {
  const bytes = byteLength(text);
  if (bytes <= CONTRACT_MAX_BYTES) return undefined;
  return {
    code: "change.budget.exceeded",
    field: "<document>",
    detail: `the contract is ${String(bytes)} bytes; the cap is ${String(CONTRACT_MAX_BYTES)} (nothing is truncated)`,
  };
};

const byteLength = (value: string): number => {
  let bytes = 0;
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    if (point <= 0x7f) bytes += 1;
    else if (point <= 0x7ff) bytes += 2;
    else if (point <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
};

/* -------------------------------------------------------------------------- */
/* Canonical emission: the compact stored form (decision 43, Appendix H).      */
/* -------------------------------------------------------------------------- */

const quote = (value: string): string => JSON.stringify(value);

const flowStringList = (values: readonly string[]): string =>
  `[${values.map((value) => quote(value)).join(", ")}]`;

const flowCommandSpec = (spec: ContractCommandSpec): string => {
  const parts = [
    `argv: ${flowStringList(spec.argv)}`,
    `cwd: ${quote(spec.cwd)}`,
    `origin: ${quote(spec.origin)}`,
  ];
  if (spec.expect !== undefined) parts.push(`expect: {exit: ${String(spec.expect.exit)}}`);
  if (spec.timeoutMs !== undefined) parts.push(`timeoutMs: ${String(spec.timeoutMs)}`);
  if (spec.mirrors !== undefined) parts.push(`mirrors: ${quote(spec.mirrors)}`);
  return `{${parts.join(", ")}}`;
};

const emitCommandSlot = (slot: ContractCommandSlot): string => {
  if (slot.kind === "cite") return `{cite: ${quote(slot.name)}}`;
  if (slot.kind === "gate") return `{gate: ${quote(slot.name)}}`;
  return flowCommandSpec(slot.spec);
};

const emitPathLine = (entry: ContractPath): string => {
  const extras: string[] = [];
  if (entry.access !== CONTRACT_DEFAULT_ACCESS) extras.push(`access: ${quote(entry.access)}`);
  if (entry.edit !== CONTRACT_DEFAULT_EDIT) extras.push(`edit: ${quote(entry.edit)}`);
  if (entry.lock !== undefined) extras.push(`lock: ${quote(entry.lock)}`);
  if (entry.lockReason !== undefined) extras.push(`lockReason: ${quote(entry.lockReason)}`);
  if (extras.length === 0) return `- ${quote(entry.path)}`;
  return `- {path: ${quote(entry.path)}, ${extras.join(", ")}}`;
};

const twoLines = (first: string, second: string, indent: string): string =>
  `${indent}${first}\n${indent}   ${second}`;

const emitFact = (fact: ContractFact): string => {
  const target = Array.isArray(fact.check.target)
    ? flowStringList(fact.check.target as readonly string[])
    : quote(fact.check.target as string);
  const second = `check: {kind: ${quote(fact.check.kind)}, target: ${target}, observed: ${quote(fact.check.observed)}}}`;
  return twoLines(`- {id: ${quote(fact.id)}, statement: ${quote(fact.statement)},`, second, "  ");
};

const emitDecision = (decision: ContractDocument["decisions"]["taken"][number]): string => {
  const tail = decision.record === undefined ? "" : `record: ${quote(decision.record)}, `;
  const second = `why: ${quote(decision.why)}, consequences: ${flowStringList(decision.consequences)}, ${tail}status: ${quote(decision.status)}}`;
  return twoLines(
    `- {id: ${quote(decision.id)}, question: ${quote(decision.question)}, choice: ${quote(decision.choice)},`,
    second,
    "",
  );
};

const emitQuestion = (question: ContractOpenQuestion): string => {
  const parts = [`- {id: ${quote(question.id)}, question: ${quote(question.question)},`];
  const secondParts = [`default: ${quote(question.default)}`];
  if (question.answer !== undefined) secondParts.push(`answer: ${quote(question.answer)}`);
  return `${parts[0]}\n   ${secondParts.join(", ")}}`;
};

/** Emit one contract as its canonical compact form. Deterministic: same value, same bytes. */
export const emitContractDocument = (document: ContractDocument): string => {
  const out: string[] = [];
  out.push(`schemaVersion: ${quote(document.schemaVersion)}`);
  out.push(`changeRef: ${quote(document.changeRef)}`);
  out.push(`revision: ${String(document.revision)}`);
  out.push(`generatedBy: ${quote(document.generatedBy)}`);
  out.push(`title: ${quote(document.title)}`);
  out.push(`kind: ${quote(document.kind)}`);
  if (document.changeType !== undefined) {
    out.push(`changeType: ${quote(document.changeType)}`);
  }
  if (document.deliveryRequest !== undefined) {
    out.push("deliveryRequest:");
    out.push(`  title: ${quote(document.deliveryRequest.title)}`);
    out.push(`  description: ${quote(document.deliveryRequest.description)}`);
    if (document.deliveryRequest.closes === true) out.push("  closes: true");
  }
  if (document.squash !== undefined) {
    out.push("squash:");
    out.push(`  commitTitle: ${quote(document.squash.commitTitle)}`);
    out.push(`  commitMessage: ${quote(document.squash.commitMessage)}`);
  }
  if (document.milestone !== undefined) {
    out.push(
      document.milestone === CONTRACT_MILESTONE_NONE
        ? `milestone: ${CONTRACT_MILESTONE_NONE}`
        : `milestone: ${quote(document.milestone)}`,
    );
  }

  out.push("goal:");
  out.push(`  statement: ${quote(document.goal.statement)}`);
  if (document.goal.docs === "none") {
    out.push(`  docs: ${CONTRACT_MILESTONE_NONE}`);
  } else {
    out.push("  docs:");
    for (const doc of document.goal.docs) out.push(`    - ${quote(doc)}`);
  }
  out.push("  scope:");
  out.push("    in:");
  for (const item of document.goal.scope.in) out.push(`      - ${quote(item)}`);
  if (document.goal.scope.interfaces.length > 0) {
    out.push("    interfaces:");
    for (const item of document.goal.scope.interfaces) {
      out.push(
        `      - {id: ${quote(item.id)}, surface: ${quote(item.surface)}, impact: ${quote(item.impact)}, contract: ${quote(item.contract)}}`,
      );
    }
  } else {
    out.push("    interfaces: []");
  }
  if (document.goal.nonGoals.length === 0) {
    out.push("  nonGoals: []");
  } else {
    out.push("  nonGoals:");
    for (const item of document.goal.nonGoals) {
      out.push(`    - {id: ${quote(item.id)}, statement: ${quote(item.statement)}}`);
    }
  }

  out.push("criteria:");
  for (const criterion of document.criteria) {
    if (criterion.vectors === undefined || criterion.vectors.length === 0) {
      out.push(
        `  - {id: ${quote(criterion.id)}, type: ${quote(criterion.type)}, statement: ${quote(criterion.statement)}}`,
      );
      continue;
    }
    out.push(`  - id: ${quote(criterion.id)}`);
    out.push(`    type: ${quote(criterion.type)}`);
    out.push(`    statement: ${quote(criterion.statement)}`);
    out.push("    vectors:");
    for (const vector of criterion.vectors) {
      out.push(`      - {input: ${quote(vector.input)}, expected: ${quote(vector.expected)}}`);
    }
  }

  if (document.facts.length === 0) {
    out.push("facts: []");
  } else {
    out.push("facts:");
    for (const fact of document.facts) out.push(emitFact(fact));
  }

  out.push("decisions:");
  if (document.decisions.taken.length === 0) {
    out.push("  taken: []");
  } else {
    out.push("  taken:");
    for (const decision of document.decisions.taken) out.push(`  ${emitDecision(decision)}`);
  }
  if (document.decisions.openQuestions.length === 0) {
    out.push("  openQuestions: []");
  } else {
    out.push("  openQuestions:");
    for (const question of document.decisions.openQuestions) {
      out.push(`  ${emitQuestion(question)}`);
    }
  }

  out.push("proofs:");
  if (document.proofs.obligations.length === 0) {
    out.push("  obligations: []");
  } else {
    out.push("  obligations:");
  }
  for (const obligation of document.proofs.obligations) {
    const parts = [
      `id: ${quote(obligation.id)}`,
      `criterion: ${quote(obligation.criterion)}`,
      `establishes: ${quote(obligation.establishes)}`,
      `observable: ${quote(obligation.observable)}`,
      `predicate: ${quote(obligation.predicate)}`,
      `method: ${quote(obligation.method)}`,
      `notProven: ${quote(obligation.notProven)}`,
    ];
    if (obligation.test !== undefined) parts.push(`test: ${quote(obligation.test)}`);
    if (obligation.command !== undefined) {
      parts.push(`command: ${emitCommandSlot(obligation.command)}`);
    }
    parts.push(`expectedOnBase: ${quote(obligation.expectedOnBase)}`);
    parts.push(`requiredForMerge: ${String(obligation.requiredForMerge)}`);
    if (obligation.addedBy !== undefined) parts.push(`addedBy: ${quote(obligation.addedBy)}`);
    out.push(`    - {${parts.join(", ")}}`);
  }
  if (document.proofs.tests.length === 0) {
    out.push("  tests: []");
  } else {
    out.push("  tests:");
  }
  for (const test of document.proofs.tests) {
    const parts = [
      `id: ${quote(test.id)}`,
      `path: ${quote(test.path)}`,
      `case: ${quote(test.case)}`,
    ];
    if (test.suiteId !== undefined) parts.push(`suiteId: ${quote(test.suiteId)}`);
    out.push(`    - {${parts.join(", ")}}`);
  }

  out.push("work:");
  out.push("  phases:");
  for (const phase of document.work.phases) {
    out.push(`    - id: ${quote(phase.id)}`);
    out.push(`      title: ${quote(phase.title)}`);
    out.push(`      goal: ${quote(phase.goal)}`);
    out.push(`      criteria: ${flowStringList(phase.criteria)}`);
    if (phase.paths.length > 0) {
      out.push("      paths:");
      for (const entry of phase.paths) out.push(`        ${emitPathLine(entry)}`);
    } else {
      out.push("      paths: []");
    }
    if (phase.steps.length === 0) {
      out.push("      steps: []");
    } else {
      out.push("      steps:");
    }
    for (const step of phase.steps) {
      out.push(`        - id: ${quote(step.id)}`);
      out.push(`          action: ${quote(step.action)}`);
      const inherits = step.paths === undefined || samePaths(step.paths, phase.paths);
      if (!inherits && step.paths !== undefined) {
        out.push("          paths:");
        for (const entry of step.paths) out.push(`            ${emitPathLine(entry)}`);
      }
      out.push(`          verify: [${step.verify.map(emitCommandSlot).join(", ")}]`);
      if (step.cites !== undefined) {
        out.push(`          cites: ${flowStringList(step.cites)}`);
      }
    }
    out.push(`      verify: [${phase.verify.map(emitCommandSlot).join(", ")}]`);
    out.push(`      dependsOn: ${flowStringList(phase.dependsOn)}`);
    out.push("      handover:");
    out.push(`        required: ${String(phase.handsOver.required)}`);
    out.push(`        nextInputs: ${flowStringList(phase.handsOver.nextInputs)}`);
    if (phase.executor !== undefined && phase.executor !== CONTRACT_DEFAULT_EXECUTOR) {
      out.push(`      executor: ${quote(phase.executor)}`);
    }
    if (phase.contextFor !== undefined) {
      out.push("      contextFor:");
      for (const role of CONTEXT_BUNDLE_ROLES) {
        const addOn = phase.contextFor[role];
        if (addOn === undefined) continue;
        out.push(`        ${role}:`);
        if (addOn.include !== undefined) {
          out.push(`          include: ${flowStringList(addOn.include)}`);
        }
        if (addOn.exclude !== undefined) {
          out.push(`          exclude: ${flowStringList(addOn.exclude)}`);
        }
      }
    }
  }
  if (document.work.commands !== undefined && document.work.commands.length > 0) {
    out.push("  commands:");
    for (const definition of document.work.commands) {
      out.push(
        `    - {name: ${quote(definition.name)}, spec: ${flowCommandSpec(definition.spec)}}`,
      );
    }
  }
  if (document.work.impactAnswers !== undefined && document.work.impactAnswers.length > 0) {
    out.push("  impactAnswers:");
    for (const answer of document.work.impactAnswers) {
      out.push(`    - {path: ${quote(answer.path)}, reason: ${quote(answer.reason)}}`);
    }
  }
  if (document.work.staticChecks !== undefined && document.work.staticChecks.length > 0) {
    out.push(`  staticChecks: ${flowStringList(document.work.staticChecks)}`);
  }

  out.push("flags:");
  out.push(`  active: ${flowStringList(document.flags.active)}`);
  if (document.flags.removed.length === 0) {
    out.push("  removed: []");
  } else {
    out.push("  removed:");
    for (const removed of document.flags.removed) {
      out.push(`    - {flag: ${quote(removed.flag)}, reason: ${quote(removed.reason)}}`);
    }
  }
  if (document.flags.risks.length === 0) {
    out.push("  risks: []");
  } else {
    out.push("  risks:");
    for (const risk of document.flags.risks) {
      out.push(
        `    - {id: ${quote(risk.id)}, statement: ${quote(risk.statement)}, mitigation: ${quote(risk.mitigation)}}`,
      );
    }
  }

  if (document.notes !== undefined) {
    out.push("notes:");
    for (const note of document.notes) {
      if (note.archived === true) {
        out.push(`  - {name: ${quote(note.name)}, archived: true, text: ${quote(note.text)}}`);
      } else {
        out.push(
          `  - {name: ${quote(note.name)}, readBy: ${flowStringList(note.readBy ?? [])}, text: ${quote(note.text)}}`,
        );
      }
    }
  }

  return `${out.join("\n")}\n`;
};

const samePaths = (left: readonly ContractPath[], right: readonly ContractPath[]): boolean =>
  left.length === right.length &&
  left.every(
    (entry, index) =>
      entry.path === right[index]?.path &&
      entry.access === right[index]?.access &&
      entry.edit === right[index]?.edit &&
      entry.lock === right[index]?.lock &&
      entry.lockReason === right[index]?.lockReason,
  );

/** Read the effective executor of a phase: absent reads `coder` (AC-F1-11). */
export const effectiveExecutor = (phase: ContractWorkPhase): ContractExecutor =>
  phase.executor ?? CONTRACT_DEFAULT_EXECUTOR;

/** Re-derive a normalized path from a parsed record (used by the compatibility reader). */
export const pathOf = (record: Record<string, unknown>): ContractPath => parsePath(record);
