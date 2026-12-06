/**
 * The earlier-shape migration (GH-435 F-10, DEC-16, NFR-14; AC-F10-3).
 *
 * `state migrate <ref> [--dry-run]` converts one change in flight from the
 * earlier specification / test plan / plan / ledger to one contract, in one
 * commit after a backup commit. It changes no value: every mapping entry is
 * either `verbatim` (the source value, byte for byte), a declared `renamed`
 * representation of the same reference (`1` becomes `PH-01`), or a declared
 * `default` the contract requires and the earlier shape never carried.
 *
 * The read set is declared here and is deliberately narrow. A fact inside the
 * read set that the contract cannot carry is collected and the whole conversion
 * is refused with `change.migrate.loss`, naming the source and the fact; the
 * earlier files stay where they are and nothing is written or committed. A fact
 * outside the read set — the specification's narrative and decision log, the
 * test plan's prose, the ledger's phase history — is not a candidate: it stays
 * in its file, which stays until the change lands (DEC-20, DM-7).
 *
 * Read set and its home:
 *   - `chg-<ref>-spec.md`: the `## 1. SUMMARY` first line becomes `title`,
 *     `goal.statement` and the one `goal.scope.in` item; the `| AC-... | ... |`
 *     rows become `criteria`.
 *   - `chg-<ref>-test-plan.md`: a `#### TC-...` block carrying both its
 *     `Test file` and its `Case` becomes one `proofs.tests` entry; a block
 *     carrying neither stays in the test plan.
 *   - `chg-<ref>-plan.yaml`: each `delivery` phase becomes one `work.phases`
 *     entry (title, goal from its summary, classified paths, criteria, verify
 *     vectors, dependsOn); the tier name must equal the ledger variant.
 *   - `chg-<ref>-pm-notes.yaml`: `milestone` becomes the header's milestone
 *     under the delivered milestone rule; `variant` is the tier source.
 *   - `chg-<ref>-open-items.yaml`: if absent, the conversion writes the
 *     canonical empty open-items document in the same commit.
 *
 * The conversion runs through the delivered typed-write transaction (T1): lock,
 * the idempotency receipt, the committed-blob comparison, whole-file validation,
 * canonical bytes through a same-directory temporary and rename, the one
 * `contract.written` event with `throughCommand: "state migrate"`, stage only the
 * written files, the delivered commit primitive, release. It holds no second
 * write path and no second schema.
 */
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleEventKind,
  type CapsulePayload,
  CHANGE_OPEN_ITEMS_FILE_SUFFIX,
  type ChangeLockPort,
  type ChangeRepositoryPort,
  type ChangeWriterRole,
  CONTRACT_FILE_SUFFIX,
  CONTRACT_MILESTONE_NONE,
  CONTRACT_SCHEMA_ID,
  CONTRACT_SECTIONS,
  type ContractDocument,
  type ContractFileStore,
  type ContractMilestoneExpectation,
} from "#contracts";
import { deriveCapsuleEventKey } from "./capsule.js";
import { canonicalOpenItemsBytes, parseOpenItemsValue } from "./change-open-items.js";
import {
  type ChangeCapsulePort,
  type ChangeGenerationFacts,
  type ChangeWriteHooks,
  runTypedChangeWrite,
} from "./change-write-transaction.js";
import { compactContract } from "./contract-compact-form.js";
import {
  type ContractYamlPort,
  emitContractDocument,
  parseContractValue,
} from "./contract-document.js";
import { formatContractIdentifier } from "./contract-identifiers.js";
import { collectContractIdentifiers } from "./contract-write.js";

/** The `generatedBy` the conversion stamps on the contract it writes. */
export const CHANGE_MIGRATE_GENERATED_BY = "state migrate@0.1.0" as const;

/** The source files the migration reads, by bytes; absent means absent. */
export type LegacySourceFiles = {
  readonly spec: string | undefined;
  readonly testPlan: string | undefined;
  readonly plan: string | undefined;
  readonly notes: string | undefined;
};

/** One mapping entry the conversion carried; `--dry-run` prints exactly these. */
export type MigrationMappingEntry = {
  /** The source fact, e.g. `chg-GH-1-plan.yaml#phases[0].title`. */
  readonly from: string;
  /** The contract field it lands in, e.g. `work.phases[0].title`. */
  readonly to: string;
  /** The carried value, verbatim for a `verbatim` entry. */
  readonly value: string;
  /** `verbatim` (byte-for-byte), `renamed` (same reference, other form) or `default`. */
  readonly form: "verbatim" | "renamed" | "default";
};

/** One fact the contract has no home for; the whole conversion is refused. */
export type MigrationUnplacedFact = {
  /** The source fact, e.g. `chg-GH-1-plan.yaml#phases[0].interactions`. */
  readonly source: string;
  /** Why it has no home. */
  readonly reason: string;
};

/** The conversion input: the change identity, its sources and the milestone rule. */
export type ChangeMigrateProjectionInput = {
  readonly changeRef: string;
  readonly yaml: ContractYamlPort;
  readonly sources: LegacySourceFiles;
  readonly milestone?: ContractMilestoneExpectation;
  /**
   * The gate names the compact stored form cites (DM-1, S-1): a verify command
   * whose argv is exactly a declared gate becomes a citation of the definition,
   * so the converted contract is the form `lint change` emits and reads.
   */
  readonly gateNames?: readonly string[];
};

/** The conversion outcome: the contract document and its mapping, or its refusals. */
export type ChangeMigrateProjection =
  | {
      readonly ok: true;
      readonly contractFile: string;
      readonly bytes: string;
      readonly document: ContractDocument;
      readonly mapping: readonly MigrationMappingEntry[];
    }
  | { readonly ok: false; readonly unplaced: readonly MigrationUnplacedFact[] }
  | {
      readonly ok: false;
      readonly code: string;
      readonly field: string;
      readonly detail: string;
    };

/** The command request. `dryRun` writes nothing and commits nothing. */
export type ChangeMigrateRequest = {
  readonly changeRef: string;
  readonly dryRun: boolean;
};

/** Everything the migration reads or commits; all I/O is injected. */
export type ChangeMigrateRuntime = {
  readonly store: ContractFileStore;
  readonly repository: ChangeRepositoryPort;
  readonly yaml: ContractYamlPort;
  readonly lockPath: (changeRef: string) => string;
  readonly lock: {
    readonly port: ChangeLockPort;
    readonly sleep: (milliseconds: number) => void;
    readonly maxAttempts?: number;
    readonly retryMs?: number;
    readonly stalenessMs?: number;
  };
  readonly generationFacts: (folder: string) => ChangeGenerationFacts;
  readonly capsule: ChangeCapsulePort & {
    readonly eventKeys: (folder: string) => readonly string[];
    readonly eventPayload: (
      folder: string,
      eventKey: string,
    ) => Readonly<Record<string, unknown>> | undefined;
  };
  /** The recorded backup SHA: HEAD before the conversion commit. */
  readonly headSha: () => Promise<string | undefined>;
  /** The earlier files' bytes, read by the edge. */
  readonly readSource: (folder: string, changeRef: string) => LegacySourceFiles;
  /** The role the conversion runs under: the PM's, at the chosen state boundary. */
  readonly role?: ChangeWriterRole;
  readonly milestone?: ContractMilestoneExpectation;
  /**
   * The gate names the compact stored form cites (S-1). The production
   * composition supplies the same `ciGateNames()` the contract write and the
   * lint compose, so a conversion writes the form the lint accepts.
   */
  readonly gateNames?: readonly string[];
};

/** The successful conversion's report. */
export type ChangeMigrateReport = {
  readonly changeRef: string;
  readonly folder: string;
  readonly contractFile: string;
  readonly openItemsFile: string;
  readonly openItemsOutcome: "created" | "present";
  readonly backupSha?: string;
  readonly commitSha?: string;
  readonly revision: 1;
  readonly mapping: readonly MigrationMappingEntry[];
  readonly writtenBytes: number;
  readonly alreadyMigrated: boolean;
};

/** The conversion outcome: a report, or one declared refusal with zero bytes. */
export type ChangeMigrateOutcome =
  | { readonly ok: true; readonly report: ChangeMigrateReport }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly field?: string;
      readonly unplaced?: readonly MigrationUnplacedFact[];
      readonly writtenBytes: 0;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringOf = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const stringsOf = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const result: string[] = [];
  for (const item of value) {
    const text = stringOf(item);
    if (text === undefined) return undefined;
    result.push(text);
  }
  return result;
};

const isEmptyValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  (isRecord(value) && Object.keys(value).length === 0);

/**
 * Every identifier an applied `contract.written` payload already records (S-3,
 * T-3): the identifiers it minted and the identifiers it added to the history.
 * The conversion reads it so its own event names only what is new to the
 * history, exactly as a `set`, `add` or `revise` does, and the payload stays
 * proportional to the conversion.
 */
const historyIdentifiers = (
  capsule: {
    readonly eventKeys: (folder: string) => readonly string[];
    readonly eventPayload: (
      folder: string,
      eventKey: string,
    ) => Readonly<Record<string, unknown>> | undefined;
  },
  folder: string,
): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const key of capsule.eventKeys(folder)) {
    const payload = capsule.eventPayload(folder, key);
    if (payload === undefined) continue;
    const allocations = payload.allocations;
    if (Array.isArray(allocations)) {
      for (const entry of allocations) {
        if (!isRecord(entry)) continue;
        const id = entry.id;
        if (typeof id === "string") ids.add(id);
      }
    }
    const stored = payload.storedIds;
    if (Array.isArray(stored)) {
      for (const id of stored) {
        if (typeof id === "string") ids.add(id);
      }
    }
  }
  return ids;
};

/** The first line of the specification's `## 1. SUMMARY` section. */
const summaryLineOf = (spec: string | undefined): string | undefined => {
  if (spec === undefined) return undefined;
  let inSummary = false;
  for (const raw of spec.split(/\r?\n/u)) {
    const line = raw.trim();
    if (/^##\s+1\.\s+SUMMARY\s*$/iu.test(line)) {
      inSummary = true;
      continue;
    }
    if (!inSummary) continue;
    if (line.startsWith("#")) return undefined;
    if (line.length === 0 || line.startsWith("|") || line.startsWith("-")) continue;
    return line;
  }
  return undefined;
};

/** The cells of one markdown table row, without the outer pipes. */
const cellsOf = (line: string): readonly string[] => {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return [];
  return trimmed
    .slice(1, trimmed.endsWith("|") ? -1 : undefined)
    .split("|")
    .map((cell) => cell.trim());
};

/** One `AC-` table row: its identifier and its statement cell. */
type LegacyCriterion = {
  readonly id: string;
  readonly statement: string | undefined;
};

/** A verify string an argument vector can carry: no shell metacharacter. */
const SHELL_METACHARACTER = /[|&;<>()$`"'\\*?{}[\]~!#\n\r]/u;

const argvOf = (command: string): readonly string[] | undefined => {
  if (SHELL_METACHARACTER.test(command)) return undefined;
  const argv = command
    .split(/\s+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
  return argv.length === 0 ? undefined : argv;
};

/** `PH-01` for the plan's numeric phase id. */
const phaseIdOf = (value: unknown): string | undefined => {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return formatContractIdentifier("PH", value, 2);
  }
  const text = stringOf(value);
  if (text !== undefined && /^PH-[0-9]{2,}$/u.test(text)) return text;
  return undefined;
};

/**
 * One declared plan path as the contract stores it: a bare path means write with
 * `edit: modify`, so the conversion emits the bare path and never a redundant
 * default (the compact stored form, decision 43).
 */
const pathOfPlan = (declared: string, folder: boolean): string =>
  folder && !declared.endsWith("/") ? `${declared}/` : declared;

const PHASE_KEYS = new Set([
  "id",
  "title",
  "kind",
  "summary",
  "scope",
  "criteria",
  "verify",
  "dependsOn",
]);

const TOP_LEVEL_KEYS = new Set(["schemaVersion", "workItemRef", "phases"]);

/**
 * One `work.phases` entry as `change.contract.v1` stores it. The stored key is
 * `handover`; the typed model names the same value `handsOver`, so the
 * conversion emits the wire shape and the parser is the only validator.
 */
type WireWorkPhase = {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly criteria: readonly string[];
  readonly paths: readonly string[];
  readonly steps: readonly unknown[];
  readonly verify: readonly {
    readonly argv: readonly string[];
    readonly cwd: string;
    readonly origin: "author";
  }[];
  readonly dependsOn: readonly string[];
  readonly handover: { readonly required: boolean; readonly nextInputs: readonly string[] };
};

type ProjectionAccumulator = {
  readonly mapping: MigrationMappingEntry[];
  readonly unplaced: MigrationUnplacedFact[];
};

/**
 * Project the earlier files onto one contract value.
 *
 * Pure: the sources arrive as text, the YAML port is injected, and every fact
 * that cannot be carried is collected rather than dropped.
 */
export const mapLegacyChange = (input: ChangeMigrateProjectionInput): ChangeMigrateProjection => {
  const acc: ProjectionAccumulator = { mapping: [], unplaced: [] };
  // Q-3: an unknown expectation places the ledger's milestone verbatim and
  // applies no rule; only a known expectation (`required` true or false) rules.
  const milestone = input.milestone;
  const ref = input.changeRef;
  const specName = `chg-${ref}-spec.md`;
  const testPlanName = `chg-${ref}-test-plan.md`;
  const planName = `chg-${ref}-plan.yaml`;
  const notesName = `chg-${ref}-pm-notes.yaml`;

  const title = summaryLineOf(input.sources.spec);
  if (title === undefined) {
    acc.unplaced.push({
      source: `${specName}#1. SUMMARY`,
      reason: "the specification carries no summary line, so the contract has no title",
    });
  } else {
    acc.mapping.push({
      from: `${specName}#1. SUMMARY`,
      to: "title",
      value: title,
      form: "verbatim",
    });
    acc.mapping.push({
      from: `${specName}#1. SUMMARY`,
      to: "goal.statement",
      value: title,
      form: "verbatim",
    });
    acc.mapping.push({
      from: `${specName}#1. SUMMARY`,
      to: "goal.scope.in",
      value: title,
      form: "verbatim",
    });
  }
  acc.mapping.push({
    from: "<declared default>",
    to: "kind",
    value: "feature",
    form: "default",
  });

  const criteria: { readonly id: string; readonly statement: string }[] = [];
  const rows = input.sources.spec === undefined ? [] : criteriaOf(input.sources.spec);
  for (const criterion of rows) {
    if (criterion.statement === undefined) {
      acc.unplaced.push({
        source: `${specName}#${criterion.id}`,
        reason: "the criterion row carries no statement",
      });
      continue;
    }
    criteria.push({ id: criterion.id, statement: criterion.statement });
    acc.mapping.push({
      from: `${specName}#${criterion.id}`,
      to: `criteria[${String(criteria.length - 1)}]`,
      value: criterion.statement,
      form: "verbatim",
    });
  }
  if (rows.length === 0) {
    acc.unplaced.push({
      source: `${specName}#criteria`,
      reason: "the specification declares no criterion and a contract declares at least one",
    });
  }

  const tests: { readonly id: string; readonly path: string; readonly testCase: string }[] = [];
  for (const test of testsOf(input.sources.testPlan)) {
    if (test.path === undefined || test.testCase === undefined) continue;
    tests.push({ id: test.id, path: test.path, testCase: test.testCase });
    acc.mapping.push({
      from: `${testPlanName}#${test.id}`,
      to: `proofs.tests[${String(tests.length - 1)}]`,
      value: test.testCase,
      form: "verbatim",
    });
  }

  const ledger = readNotes(input.sources.notes, input.yaml, notesName, acc);
  const milestoneValue = resolveMilestone(ledger.milestone, milestone, notesName, acc);

  const phases = projectPlan(
    input.sources.plan,
    input.yaml,
    ledger.variant,
    new Set(criteria.map((criterion) => criterion.id)),
    planName,
    input.gateNames ?? [],
    acc,
  );

  if (acc.unplaced.length > 0) return { ok: false, unplaced: acc.unplaced };
  if (phases === undefined) {
    return {
      ok: false,
      unplaced: [
        {
          source: `${planName}#phases`,
          reason: "the plan declares no delivery phase and a contract declares at least one",
        },
      ],
    };
  }

  const value: Record<string, unknown> = {
    schemaVersion: CONTRACT_SCHEMA_ID,
    changeRef: ref,
    revision: 1,
    generatedBy: CHANGE_MIGRATE_GENERATED_BY,
    title: title ?? "",
    kind: "feature",
    ...(milestoneValue === undefined ? {} : { milestone: milestoneValue }),
    goal: {
      statement: title ?? ref,
      docs: "none",
      scope: { in: [title ?? ref], interfaces: [] },
      nonGoals: [],
    },
    criteria: criteria.map((criterion) => ({
      id: criterion.id,
      type: "example",
      statement: criterion.statement,
    })),
    facts: [],
    decisions: { taken: [], openQuestions: [] },
    proofs: {
      obligations: [],
      tests: tests.map((test) => ({ id: test.id, path: test.path, case: test.testCase })),
    },
    work: { phases },
    flags: { active: [], removed: [], risks: [] },
  };

  const parsed = parseContractValue(value, {
    ...(milestone === undefined ? {} : { milestone }),
  });
  if (!parsed.ok) {
    const first = parsed.failures[0];
    return {
      ok: false,
      code: first?.code ?? "change.schema.invalid",
      field: first?.field ?? "<document>",
      detail: first?.detail ?? "the conversion does not validate",
    };
  }
  // S-1 (DM-1, AC-F1-8): the contract is stored in the compact form. The
  // conversion compacts the projected document with the gate names the contract
  // write and the lint compose, so a verify slot lands as a citation of a
  // definition instead of an inline command the tool's own lint would refuse
  // with `change.canonical.diverges`. The compacted bytes are the idempotence
  // key and the written bytes.
  const compacted = compactContract(parsed.document, { gateNames: input.gateNames ?? [] });
  if (!compacted.ok) {
    const first = compacted.failures[0];
    return {
      ok: false,
      code: first?.code ?? "change.schema.invalid",
      field: first?.field ?? "<document>",
      detail: first?.detail ?? "the conversion does not compact",
    };
  }
  return {
    ok: true,
    contractFile: `chg-${ref}${CONTRACT_FILE_SUFFIX}`,
    bytes: emitContractDocument(compacted.document),
    document: compacted.document,
    mapping: acc.mapping,
  };
};

/** The `AC-` rows of the specification, in document order. */
const criteriaOf = (spec: string): readonly LegacyCriterion[] => {
  const found: LegacyCriterion[] = [];
  for (const line of spec.split(/\r?\n/u)) {
    const cells = cellsOf(line);
    const id = cells[0];
    if (id === undefined || !/^AC-[A-Za-z0-9-]+$/u.test(id)) continue;
    found.push({ id, statement: stringOf(cells[1]) });
  }
  return found;
};

/** Strip one pair of surrounding double quotes from a quoted case name. */
const unquote = (value: string): string =>
  value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;

/** One `TC-` block of the test plan: its identifier, file and case. */
type LegacyTest = {
  readonly id: string;
  readonly path: string | undefined;
  readonly testCase: string | undefined;
};

const testsOf = (testPlan: string | undefined): readonly LegacyTest[] => {
  if (testPlan === undefined) return [];
  const found: LegacyTest[] = [];
  let current: { id: string; path?: string; testCase?: string } | undefined;
  const flush = (): void => {
    if (current === undefined) return;
    found.push({ id: current.id, path: current.path, testCase: current.testCase });
    current = undefined;
  };
  for (const raw of testPlan.split(/\r?\n/u)) {
    const line = raw.trim();
    const heading = /^####\s+(TC-[A-Za-z0-9-]+)\s+-\s+/u.exec(line);
    if (heading !== null) {
      flush();
      current = { id: heading[1] ?? "" };
      continue;
    }
    if (current === undefined) continue;
    const testFile = /^\*\*Test file\*\*:\s+`([^`]+)`/u.exec(line);
    if (testFile !== null) {
      const path = testFile[1];
      if (path !== undefined) current.path = path;
      continue;
    }
    const testCase = /^\*\*Case\*\*:\s+`([^`]+)`/u.exec(line);
    if (testCase !== null) {
      const testName = testCase[1];
      // The plan quotes a case as a string literal; the name is the inner text.
      if (testName !== undefined) current.testCase = unquote(testName);
    }
  }
  flush();
  return found;
};

type LedgerRead = {
  readonly milestone?: string;
  readonly variant?: string;
};

/** Read the ledger's milestone and variant; a malformed ledger has no home. */
const readNotes = (
  notes: string | undefined,
  yaml: ContractYamlPort,
  notesName: string,
  acc: ProjectionAccumulator,
): LedgerRead => {
  if (notes === undefined) return {};
  const parsed = yaml.parse(notes);
  if (!parsed.ok || !isRecord(parsed.value)) {
    acc.unplaced.push({
      source: notesName,
      reason: "the ledger does not parse, so its milestone has no home",
    });
    return {};
  }
  const declaredMilestone = stringOf(parsed.value.milestone);
  const declaredVariant = stringOf(parsed.value.variant);
  return {
    ...(declaredMilestone === undefined ? {} : { milestone: declaredMilestone }),
    ...(declaredVariant === undefined ? {} : { variant: declaredVariant }),
  };
};

/** The milestone the header may carry, or the fact that has no home. */
const resolveMilestone = (
  declared: string | undefined,
  expectation: ContractMilestoneExpectation | undefined,
  notesName: string,
  acc: ProjectionAccumulator,
): string | undefined => {
  const source = `${notesName}#milestone`;
  // Q-3: an unknown expectation is not the synthetic "no milestone" rule. It
  // places the ledger's milestone verbatim and applies nothing; the parser
  // accepts the declared value when no expectation is supplied.
  if (expectation === undefined) {
    if (declared === undefined) return undefined;
    acc.mapping.push({ from: source, to: "milestone", value: declared, form: "verbatim" });
    return declared;
  }
  if (expectation.required) {
    if (declared === undefined) {
      acc.unplaced.push({
        source,
        reason: "the ticket carries a milestone and the ledger does not declare it",
      });
      return undefined;
    }
    if (expectation.expected !== undefined && declared !== expectation.expected) {
      acc.unplaced.push({
        source,
        reason: "the ledger's milestone is not the tracker milestone title verbatim",
      });
      return undefined;
    }
    acc.mapping.push({ from: source, to: "milestone", value: declared, form: "verbatim" });
    return declared;
  }
  if (declared === undefined) return undefined;
  if (declared !== CONTRACT_MILESTONE_NONE) {
    acc.unplaced.push({
      source,
      reason: "the ticket carries no milestone, so only the `none` exemption has a home",
    });
    return undefined;
  }
  acc.mapping.push({
    from: source,
    to: "milestone",
    value: CONTRACT_MILESTONE_NONE,
    form: "verbatim",
  });
  return CONTRACT_MILESTONE_NONE;
};

/** Project the plan's phases onto the contract's work section. */
const projectPlan = (
  plan: string | undefined,
  yaml: ContractYamlPort,
  variant: string | undefined,
  criteriaIds: ReadonlySet<string>,
  planName: string,
  gateNames: readonly string[],
  acc: ProjectionAccumulator,
): readonly WireWorkPhase[] | undefined => {
  if (plan === undefined) return undefined;
  const parsed = yaml.parse(plan);
  if (!parsed.ok || !isRecord(parsed.value)) {
    acc.unplaced.push({
      source: planName,
      reason: "the plan does not parse, so its phases have no home",
    });
    return undefined;
  }
  const root = parsed.value;
  // T-2: the compact stored form rewrites an inline command as a citation of one
  // definition named `cmd-<nn>`; the mapping names that definition beside the
  // phase slot, so the dry run audits where the argument vector lands.
  const definitionIndexByVector = new Map<string, number>();
  const definitionMapping = (source: string, argv: readonly string[], command: string): void => {
    if (gateNames.includes(argv.join(" "))) return;
    const vector = argv.join("\u0000");
    const known = definitionIndexByVector.get(vector);
    if (known !== undefined) return;
    const index = definitionIndexByVector.size;
    definitionIndexByVector.set(vector, index);
    acc.mapping.push({
      from: `${source}.verify`,
      to: `work.commands[${String(index)}] (cmd-${String(index + 1).padStart(2, "0")})`,
      value: command,
      form: "renamed",
    });
  };

  for (const key of Object.keys(root)) {
    if (TOP_LEVEL_KEYS.has(key) || isEmptyValue(root[key])) continue;
    if (key === "tier") {
      projectTier(root.tier, variant ?? "full", planName, acc);
      continue;
    }
    if (key === "defaultWeightClass" && root[key] === "standard") continue;
    acc.unplaced.push({
      source: `${planName}#${key}`,
      reason: `change.contract.v1 declares no ${key} field`,
    });
  }

  if (!Array.isArray(root.phases)) return undefined;
  const phases: WireWorkPhase[] = [];
  for (const [index, raw] of root.phases.entries()) {
    const source = `${planName}#phases[${String(index)}]`;
    if (!isRecord(raw)) {
      acc.unplaced.push({ source, reason: "the phase is not a mapping" });
      continue;
    }
    for (const key of Object.keys(raw)) {
      if (PHASE_KEYS.has(key) || isEmptyValue(raw[key])) continue;
      acc.unplaced.push({
        source: `${source}.${key}`,
        reason: `change.contract.v1 declares no phase ${key} field`,
      });
    }
    if (raw.kind !== "delivery") {
      acc.unplaced.push({
        source: `${source}.kind`,
        reason: `a ${String(raw.kind)} phase has no home; only delivery work converts`,
      });
      continue;
    }
    const id = phaseIdOf(raw.id);
    const title = stringOf(raw.title);
    if (id === undefined || title === undefined) {
      acc.unplaced.push({ source, reason: "the phase declares no usable id and title" });
      continue;
    }
    const phaseIndex = phases.length;
    const scope = isRecord(raw.scope) ? raw.scope : {};
    const paths: string[] = [];
    for (const key of ["files", "packages", "folders"] as const) {
      const declared = stringsOf(scope[key]);
      if (declared === undefined) {
        if (scope[key] !== undefined) {
          acc.unplaced.push({
            source: `${source}.scope.${key}`,
            reason: "the scope entry is not a list of paths",
          });
        }
        continue;
      }
      for (const entry of declared) {
        paths.push(pathOfPlan(entry, key === "folders"));
        acc.mapping.push({
          from: `${source}.scope.${key}`,
          to: `work.phases[${String(phaseIndex)}].paths[${String(paths.length - 1)}]`,
          value: entry,
          form: key === "folders" && !entry.endsWith("/") ? "renamed" : "verbatim",
        });
      }
    }

    const phaseCriteria = stringsOf(raw.criteria);
    if (phaseCriteria === undefined || phaseCriteria.length === 0) {
      acc.unplaced.push({
        source: `${source}.criteria`,
        reason: "the phase cites no criterion and a contract phase cites at least one",
      });
      continue;
    }
    for (const cited of phaseCriteria) {
      if (!criteriaIds.has(cited)) {
        acc.unplaced.push({
          source: `${source}.criteria`,
          reason: `the cited criterion ${cited} is not declared by the specification`,
        });
        continue;
      }
      acc.mapping.push({
        from: `${source}.criteria`,
        to: `work.phases[${String(phaseIndex)}].criteria`,
        value: cited,
        form: "verbatim",
      });
    }

    const verify: WireWorkPhase["verify"][number][] = [];
    for (const command of stringsOf(raw.verify) ?? []) {
      const argv = argvOf(command);
      if (argv === undefined) {
        acc.unplaced.push({
          source: `${source}.verify`,
          reason: `the command ${command} is a shell string; an argument vector cannot carry it`,
        });
        continue;
      }
      verify.push({ argv, cwd: ".", origin: "author" });
      acc.mapping.push({
        from: `${source}.verify`,
        to: `work.phases[${String(phaseIndex)}].verify[${String(verify.length - 1)}]`,
        value: command,
        form: "renamed",
      });
      definitionMapping(source, argv, command);
    }

    const dependsOn: string[] = [];
    for (const dependency of Array.isArray(raw.dependsOn) ? raw.dependsOn : []) {
      const referenced = phaseIdOf(dependency);
      if (referenced === undefined) {
        acc.unplaced.push({
          source: `${source}.dependsOn`,
          reason: `the dependency ${String(dependency)} has no phase home`,
        });
        continue;
      }
      dependsOn.push(referenced);
      acc.mapping.push({
        from: `${source}.dependsOn`,
        to: `work.phases[${String(phaseIndex)}].dependsOn`,
        value: String(dependency),
        form: "renamed",
      });
    }

    const summary = stringOf(raw.summary);
    const goal = summary ?? title;
    acc.mapping.push({
      from: summary === undefined ? "<declared default>" : `${source}.summary`,
      to: `work.phases[${String(phaseIndex)}].goal`,
      value: goal,
      form: summary === undefined ? "default" : "verbatim",
    });
    acc.mapping.push({
      from: `${source}.title`,
      to: `work.phases[${String(phaseIndex)}].title`,
      value: title,
      form: "verbatim",
    });

    phases.push({
      id,
      title,
      goal,
      criteria: phaseCriteria,
      paths,
      steps: [],
      verify,
      dependsOn,
      handover: { required: false, nextInputs: [] },
    });
  }
  return phases.length === 0 ? undefined : phases;
};

/** The tier name must equal the ledger variant; any other tier fact has no home. */
const projectTier = (
  tier: unknown,
  variant: string,
  planName: string,
  acc: ProjectionAccumulator,
): void => {
  if (!isRecord(tier)) {
    acc.unplaced.push({
      source: `${planName}#tier`,
      reason: "the tier declaration is not a mapping",
    });
    return;
  }
  for (const key of Object.keys(tier)) {
    if (key === "name" || isEmptyValue(tier[key])) continue;
    acc.unplaced.push({
      source: `${planName}#tier.${key}`,
      reason: `change.contract.v1 derives the tier from the ledger variant; ${key} has no home`,
    });
  }
  if (tier.name !== undefined && tier.name !== variant) {
    acc.unplaced.push({
      source: `${planName}#tier.name`,
      reason: `the plan's tier ${String(tier.name)} is not the ledger variant ${variant}`,
    });
  }
};

const refusal = (
  code: string,
  detail: string,
  extra: { readonly field?: string; readonly unplaced?: readonly MigrationUnplacedFact[] } = {},
): ChangeMigrateOutcome => ({
  ok: false,
  code,
  detail,
  ...(extra.field === undefined ? {} : { field: extra.field }),
  ...(extra.unplaced === undefined ? {} : { unplaced: extra.unplaced }),
  writtenBytes: 0,
});

/** The canonical empty open-items document the conversion writes when absent. */
const emptyOpenItemsBytes = (changeRef: string): string => {
  const parsed = parseOpenItemsValue({
    schemaVersion: "change.open-items.v1",
    changeRef,
    revision: 1,
    generatedBy: CHANGE_MIGRATE_GENERATED_BY,
    blockers: [],
    questions: [],
    decisions: [],
  });
  if (!parsed.ok) throw new Error("the canonical empty open-items document does not parse");
  return canonicalOpenItemsBytes(parsed.document);
};

/**
 * Run one migration through the delivered transaction.
 *
 * Total: every path returns an outcome, the open-items file is restored on a
 * refusal, and the conversion is one commit after the recorded backup SHA.
 */
export const runChangeMigrate = async (
  runtime: ChangeMigrateRuntime,
  request: ChangeMigrateRequest,
): Promise<ChangeMigrateOutcome> => {
  const located = runtime.store.resolve(request.changeRef);
  if (!located.ok) return refusal(located.code, located.detail);

  const sources = runtime.readSource(located.folder, request.changeRef);
  const projection = mapLegacyChange({
    changeRef: request.changeRef,
    yaml: runtime.yaml,
    sources,
    ...(runtime.milestone === undefined ? {} : { milestone: runtime.milestone }),
    ...(runtime.gateNames === undefined ? {} : { gateNames: runtime.gateNames }),
  });
  if (!projection.ok) {
    if ("unplaced" in projection) {
      const named = projection.unplaced.map((fact) => `${fact.source}: ${fact.reason}`).join("; ");
      return refusal("change.migrate.loss", `the migration would drop content: ${named}`, {
        unplaced: projection.unplaced,
      });
    }
    return refusal(projection.code, projection.detail, { field: projection.field });
  }

  const contractFile = `${located.folder}/${projection.contractFile}`;
  const openItemsFile = `${located.folder}/chg-${request.changeRef}${CHANGE_OPEN_ITEMS_FILE_SUFFIX}`;
  const stored = runtime.store.read(contractFile);
  const openItemsPresent = runtime.store.read(openItemsFile) !== undefined;

  if (request.dryRun) {
    return {
      ok: true,
      report: {
        changeRef: request.changeRef,
        folder: located.folder,
        contractFile,
        openItemsFile,
        openItemsOutcome: openItemsPresent ? "present" : "created",
        revision: 1,
        mapping: projection.mapping,
        writtenBytes: 0,
        alreadyMigrated: stored === projection.bytes,
      },
    };
  }

  if (stored === projection.bytes) {
    return {
      ok: true,
      report: {
        changeRef: request.changeRef,
        folder: located.folder,
        contractFile,
        openItemsFile,
        openItemsOutcome: openItemsPresent ? "present" : "created",
        revision: 1,
        mapping: projection.mapping,
        writtenBytes: 0,
        alreadyMigrated: true,
      },
    };
  }
  if (stored !== undefined) {
    return refusal(
      "change.revision.stale",
      "a stored contract differs from the conversion; a migration never overwrites a written contract",
      { field: "revision" },
    );
  }

  const backupSha = await runtime.headSha();
  const previousOpenItems = runtime.store.read(openItemsFile);
  if (!openItemsPresent) {
    runtime.store.writeAtomic(openItemsFile, emptyOpenItemsBytes(request.changeRef));
  }

  const extraFiles = openItemsPresent ? [] : [openItemsFile];
  const repository: ChangeRepositoryPort = {
    commit: (commit) =>
      runtime.repository.commit(
        extraFiles.length === 0 ? commit : { ...commit, files: [...commit.files, ...extraFiles] },
      ),
  };

  const eventKey = deriveCapsuleEventKey([request.changeRef, "state migrate", projection.bytes]);
  const hooks: ChangeWriteHooks<ContractDocument> = {
    decode: (text) => {
      const parsed = runtime.yaml.parse(text);
      return parsed.ok ? parsed.value : undefined;
    },
    parse: (value) => {
      const parsed = parseContractValue(value, {
        ...(runtime.milestone === undefined ? {} : { milestone: runtime.milestone }),
      });
      return parsed.ok
        ? { ok: true, document: parsed.document }
        : {
            ok: false,
            issues: parsed.failures.map((failure) => ({
              code: "change.schema.invalid" as const,
              field: failure.field,
              detail: failure.detail,
            })),
          };
    },
    base: () => projection.document,
    canonicalBytes: emitContractDocument,
    validate: () => [],
    isReplay: (_document, idempotencyKey) =>
      runtime.capsule
        .eventKeys(located.folder)
        .includes(deriveCapsuleEventKey([request.changeRef, "state migrate", idempotencyKey])),
    revisionOf: (document) => document.revision,
    withRevision: (document, revision) => ({ ...document, revision }),
    changeRefOf: (document) => document.changeRef,
  };

  // S-3, T-3: the conversion's own event names only the identifiers new to the
  // change's history, so a migrated change's history covers its author-named
  // identifiers as well as the ones a later write allocates.
  const historic = historyIdentifiers(runtime.capsule, located.folder);
  const storedIds = collectContractIdentifiers(projection.document).filter(
    (id) => !historic.has(id),
  );
  const stateEvent: {
    kind: CapsuleEventKind;
    eventKey: string;
    payload: CapsulePayload;
  } = {
    kind: "contract.written",
    eventKey,
    payload: {
      revision: 1,
      sections: [...CONTRACT_SECTIONS],
      reason: "migrate the earlier shape",
      throughCommand: "state migrate",
      ...(storedIds.length === 0 ? {} : { storedIds }),
    },
  };

  // U-2: the conversion's own `contract.written` event can meet the 4 KiB
  // capsule payload cap on its own, because it names every stored identifier
  // when the history is empty. Map that refusal to the declared
  // `change.budget.exceeded` identity (consequence `not_landed`) with a hint
  // that fits a conversion: it cannot be split by section the way a write can.
  const mappedCapsule: ChangeMigrateRuntime["capsule"] = {
    ...runtime.capsule,
    append: (event) => {
      const appended = runtime.capsule.append(event);
      if (appended.ok) return appended;
      if (appended.code === "capsule.payload-cap") {
        return {
          ok: false,
          code: "change.budget.exceeded",
          detail: `the applied event payload exceeds the ${String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES)}-byte capsule cap: a conversion records every stored identifier in one event and cannot be split by section; reduce the change's stored identifiers below the cap and retry`,
        };
      }
      return appended;
    },
  };

  const outcome = await runTypedChangeWrite(
    {
      clock: { nowIso: () => "" },
      store: runtime.store,
      repository,
      decode: hooks.decode,
      lockPath: runtime.lockPath(request.changeRef),
      lock: runtime.lock,
      generationFacts: runtime.generationFacts,
      validate: () => [],
      capsule: mappedCapsule,
    },
    {
      changeRef: request.changeRef,
      role: runtime.role ?? "pm",
      idempotencyKey: projection.bytes,
      generatedBy: CHANGE_MIGRATE_GENERATED_BY,
      mutate: () => projection.document,
      message: { subject: `docs(${request.changeRef}): migrate the earlier shape` },
      stateEvent,
    },
    hooks,
  );

  if (!outcome.ok) {
    if (!openItemsPresent) runtime.store.restore(openItemsFile, previousOpenItems);
    return refusal(outcome.code, outcome.detail, {
      ...(outcome.field === undefined ? {} : { field: outcome.field }),
    });
  }

  return {
    ok: true,
    report: {
      changeRef: request.changeRef,
      folder: located.folder,
      contractFile,
      openItemsFile,
      openItemsOutcome: openItemsPresent ? "present" : "created",
      ...(backupSha === undefined ? {} : { backupSha }),
      ...(outcome.report.commitSha === undefined ? {} : { commitSha: outcome.report.commitSha }),
      revision: 1,
      mapping: projection.mapping,
      writtenBytes: new TextEncoder().encode(projection.bytes).length,
      alreadyMigrated: false,
    },
  };
};
