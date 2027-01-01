/**
 * The contract write path (GH-435 F-2, F-7; AC-F2-1..AC-F2-7, AC-F7-1..AC-F7-4,
 * AC-F10-1).
 *
 * Every write runs the delivered typed-write transaction, unchanged in order:
 * resolve, lock, the idempotency receipt, the committed-blob comparison, the
 * expected revision and generation, the role, whole-file validation, the
 * canonical rename, the one declared event, stage-only-the-written-file, the
 * delivered commit primitive, the report. This module supplies the contract's
 * document hooks and its refusals; it holds no second write path, no second
 * schema and no second commit.
 *
 * The idempotency receipt is read from the state store, not from the file: the
 * contract schema declares no receipt field, so the applied key's event is the
 * receipt and a replay returns the recorded result with no second revision and
 * no second event.
 */
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleEvent,
  type CapsuleEventKind,
  CHANGE_WRITER_ROLES,
  type ChangeLockPort,
  type ChangeRegisterGrammar,
  type ChangeRepositoryPort,
  type ChangeStoreLocation,
  type ChangeWriterRole,
  COMMIT_MAX_SUBJECT_CHARS,
  COMMIT_TYPES,
  CONTRACT_ACCESS_VALUES,
  CONTRACT_DEFAULT_ACCESS,
  CONTRACT_DEFAULT_EDIT,
  CONTRACT_EDIT_VALUES,
  CONTRACT_FLAGS,
  CONTRACT_MAX_BYTES,
  CONTRACT_OWNER_FLAGS,
  CONTRACT_PATH_SYNC_MAX_ENTRIES,
  CONTRACT_PM_REMOVABLE_FLAGS,
  CONTRACT_SCHEMA_ID,
  CONTRACT_SECTIONS,
  type ContractDocument,
  type ContractFailure,
  type ContractFileStore,
  type ContractMilestoneExpectation,
  type ContractSection,
  type MessageMeta,
} from "#contracts";
import {
  buildMessageContext,
  composeMessage,
  contractClassifiedPayload,
  contractWrittenPayload,
  messageMetaOf,
  renderedCommitBody,
} from "../messages/index.js";
import {
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  acceptanceTestPathViolation,
} from "./acceptance-guard.js";
import { canonicalCapsuleJson, deriveCapsuleEventKey } from "./capsule.js";
import {
  type ChangeIssue,
  type ChangeScannedString,
  deriveChangeIdempotencyKey,
  identifierViolations,
} from "./change-open-items.js";
import {
  type ChangeCapsulePort,
  type ChangeGenerationFacts,
  type ChangeTransactionRefusal,
  type ChangeWriteHooks,
  runTypedChangeWrite,
} from "./change-write-transaction.js";
import {
  COMMAND_POLICY_DENIAL_CODE,
  type ContractCommandPolicyFacts,
  refusedCitedCommand,
} from "./command-policy.js";
import { commitTypeForPhase } from "./commit-skeleton.js";
import { compactContract } from "./contract-compact-form.js";
import { isLegacyChangeFolder } from "./contract-compatibility.js";
import type { ContractYamlPort } from "./contract-document.js";
import {
  checkContractBytes,
  emitContractDocument,
  parseContractValue,
  phaseTitleViolation,
} from "./contract-document.js";
import {
  allocateIdentifiers,
  type ContractIdentifierMapping,
  parseStepIdentifier,
  phaseIdentifierViolation,
} from "./contract-identifiers.js";
import { deriveContractPlan } from "./contract-scope.js";
import { recordedPathOnlyLintOutcome } from "./gate-reuse.js";
import {
  evaluateImpactPins,
  type ImpactFacts,
  impactInputOf,
  impactPinDetail,
} from "./impact-scan.js";
import { obligationGuardIssues } from "./obligation-status.js";
import { globToRegExp } from "./plan-paths.js";
import { validatePlanValue } from "./plan-validate.js";
import { checkSurfaceMap, type SurfaceMapRead } from "./surface-map.js";

/** The writing verbs (F-2, GH-526 DEC-03). */
export const CONTRACT_WRITE_VERBS = ["set", "add", "revise", "classify", "path-sync"] as const;

/** One writing verb. */
export type ContractWriteVerb = (typeof CONTRACT_WRITE_VERBS)[number];

/**
 * The rights over each section (AC-F2-6).
 *
 * Only the contract author writes `proofs`; the acceptance author writes the
 * criteria it accepts; the PM and the owner classify. An undeclared role is
 * `change.schema.invalid` (the transaction's step 8) and a declared role
 * without rights over the section is `change.role.forbidden`.
 */
export const CONTRACT_SECTION_ROLES: Readonly<
  Record<ContractSection, readonly ChangeWriterRole[]>
> = {
  goal: ["contract-author"],
  criteria: ["contract-author", "acceptance-author"],
  facts: ["contract-author"],
  decisions: ["contract-author"],
  proofs: ["contract-author"],
  work: ["contract-author"],
  flags: ["contract-author", "pm", "owner"],
};

/** The sections `contract set` writes when it carries no `--section`. */
export const CONTRACT_AUTHOR_SECTIONS: readonly ContractSection[] = [
  "goal",
  "criteria",
  "facts",
  "decisions",
  "proofs",
  "work",
];

/** One allocatable list a `set` form can carry, with its prefix (F-8). */
type SetListSpec = {
  readonly section: ContractSection;
  readonly path: readonly string[];
  readonly prefix: string;
};

/**
 * The lists `set` allocates: every change-local list the author owns. `flags`
 * is absent on purpose — the section changes only through `contract classify`
 * (F-7).
 */
const SET_LIST_SPECS: readonly SetListSpec[] = [
  { section: "criteria", path: ["criteria"], prefix: "AC" },
  { section: "facts", path: ["facts"], prefix: "VFACT" },
  { section: "decisions", path: ["decisions", "taken"], prefix: "DEC" },
  { section: "decisions", path: ["decisions", "openQuestions"], prefix: "OQ" },
  { section: "proofs", path: ["proofs", "obligations"], prefix: "PROOF" },
  { section: "proofs", path: ["proofs", "tests"], prefix: "TC" },
  { section: "work", path: ["work", "phases"], prefix: "PH" },
  { section: "goal", path: ["goal", "nonGoals"], prefix: "NG" },
  { section: "goal", path: ["goal", "scope", "interfaces"], prefix: "API" },
];

/** The step identifier parts, read as fields (the allocator owns the grammar). */
const parseStepIdentifierValue = parseStepIdentifier;

/** The step groups one stored list of phases already carries, by phase id. */
const storedStepGroups = (phases: unknown): Map<string, number[]> => {
  const groups = new Map<string, number[]>();
  if (!Array.isArray(phases)) return groups;
  for (const phase of phases) {
    if (!isRecord(phase)) continue;
    const parent = line(phase.id);
    if (parent === undefined || !Array.isArray(phase.steps)) continue;
    const used = groups.get(parent) ?? [];
    for (const step of phase.steps) {
      if (!isRecord(step)) continue;
      const parsed = typeof step.id === "string" ? parseStepIdentifierValue(step.id) : undefined;
      if (parsed !== undefined) used.push(parsed.group);
    }
    groups.set(parent, used);
  }
  return groups;
};

/**
 * The step groups a parent's historic step identifiers have used, by phase id
 * (Q-1): an identifier an earlier revision stored is never re-minted, so a
 * dropped `PH-<nn>-S<nn>` counts as used even when the current document no
 * longer carries it.
 */
const historicStepGroups = (historic: readonly string[]): Map<string, number[]> => {
  const groups = new Map<string, number[]>();
  for (const id of historic) {
    const parsed = parseStepIdentifierValue(id);
    if (parsed === undefined) continue;
    const used = groups.get(parsed.parent) ?? [];
    if (!used.includes(parsed.group)) used.push(parsed.group);
    groups.set(parsed.parent, used);
  }
  return groups;
};

/** Merge one parent's historic step groups into the stored groups (Q-1). */
const mergeStepGroups = (groups: Map<string, number[]>, extra: Map<string, number[]>): void => {
  for (const [parent, values] of extra) {
    const used = groups.get(parent) ?? [];
    for (const value of values) {
      if (!used.includes(value)) used.push(value);
    }
    groups.set(parent, used);
  }
};

/** One step awaiting an allocated identifier, with the object it belongs to. */
type PendingStep = {
  readonly parent: string;
  readonly group: number;
  readonly step: Record<string, unknown>;
};

/** The identifiers a write's own form stores, checked against the history (S-3, S-4). */
type StepIdentifierFacts = {
  /** Every identifier the current document stores. */
  readonly stored: ReadonlySet<string>;
  /** Every identifier the change has ever stored. */
  readonly historic: ReadonlySet<string>;
};

/**
 * Give one phase's id-less steps their `PH-<nn>-S<nn>` requests (F-15).
 *
 * S-4: an id-carrying step whose identifier is historic and no longer stored is
 * refused with the message the top-level items give, in a `set` form and in a
 * `revise` patch of the parent phase. S-5: an id-carrying step's group counts as
 * used before the id-less ones are numbered, and its identifier is reported in
 * `formIds`, so the allocator can never land one identifier twice.
 */
const collectStepRequests = (
  phase: Record<string, unknown>,
  parent: string,
  groups: Map<string, number[]>,
  field: string,
  failures: ContractFailure[],
  pending: PendingStep[],
  facts: StepIdentifierFacts,
  formIds: string[],
): void => {
  if (!Array.isArray(phase.steps)) return;
  const used = [...(groups.get(parent) ?? [])];
  for (const [index, step] of (phase.steps as unknown[]).entries()) {
    if (!isRecord(step)) continue;
    const id = line(step.id);
    if (id !== undefined) {
      // T-7: one submitted form may not carry the same identifier twice: the
      // write refuses it with the message the top-level items give, so it never
      // lands a document the next lint refuses with `change.id.duplicate`.
      if (formIds.includes(id)) {
        failures.push(
          failure(
            "change.id.duplicate",
            `${field}.steps[${String(index)}].id`,
            `${id} is stored more than once`,
          ),
        );
        continue;
      }
      formIds.push(id);
      const parsed = parseStepIdentifierValue(id);
      if (parsed === undefined || parsed.parent !== parent) {
        failures.push(
          failure(
            "change.schema.invalid",
            `${field}.steps[${String(index)}].id`,
            "a step identifier is PH-<nn>-S<nn> of its phase",
          ),
        );
        continue;
      }
      if (!facts.stored.has(id) && facts.historic.has(id)) {
        failures.push(
          failure(
            "change.ref.unresolved",
            `${field}.steps[${String(index)}].id`,
            `the identifier ${id} is historic but no longer stored; existing identifiers: ${[...facts.stored].join(", ")}`,
          ),
        );
        continue;
      }
      // S-5: the group this step already carries counts as used.
      if (!used.includes(parsed.group)) used.push(parsed.group);
      continue;
    }
    const group = nextStepGroup(parent, used);
    used.push(group);
    pending.push({ parent, group, step });
  }
  groups.set(parent, used);
};

/**
 * Allocate every identifier a `set` form's items need (F-8, F-15): an id-less
 * creation is minted by the tool, an id-carrying item is validated against the
 * register grammar and the duplicate rule, a step is allocated `PH-<nn>-S<nn>`,
 * and a temporary alias is substituted and never stored.
 *
 * `value` already carries the form's sections; this helper rewrites the lists in
 * place and returns the value plus the one atomic mapping. A failure returns no
 * mapping, so the caller writes nothing.
 */
const prepareSetSections = (input: {
  readonly value: Record<string, unknown>;
  readonly stored: Record<string, unknown> | undefined;
  readonly current: ContractDocument | undefined;
  readonly grammar: ChangeRegisterGrammar;
  readonly idempotencyKey: string;
  readonly sections: readonly ContractSection[];
  /** Every identifier the change has ever minted (N-8). */
  readonly historic: readonly string[];
}):
  | { readonly value: Record<string, unknown>; readonly mapping: ContractIdentifierMapping }
  | { readonly failures: readonly ContractFailure[] } => {
  const failures: ContractFailure[] = [];
  const included = new Set<string>(input.sections);
  const baseIds = input.current === undefined ? [] : collectContractIdentifiers(input.current);
  const replacedBaseIds = new Set<string>();
  if (input.stored !== undefined) {
    for (const spec of SET_LIST_SPECS) {
      if (!included.has(spec.section)) continue;
      const list = readPath(input.stored, spec.path);
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const id = knownId(item);
        if (id !== undefined) replacedBaseIds.add(id);
      }
    }
  }
  // N-8: allocation is above every identifier the contract has ever stored, so
  // a reordering `set` mints a new identifier and never renumbers a stored one.
  // Duplicate detection still ignores the replaced lists' own identifiers, so a
  // form may carry an existing id forward. The high-water set also carries the
  // change's whole `contract.written` history (N-8): an identifier a `set`
  // dropped is never re-minted for other content.
  const existing = [...baseIds];
  const seen = new Set<string>(baseIds.filter((id) => !replacedBaseIds.has(id)));
  const allocationExisting = [...baseIds];
  for (const id of input.historic) {
    if (!allocationExisting.includes(id)) allocationExisting.push(id);
  }
  const creations: {
    readonly prefix: string;
    readonly alias?: string;
    readonly scope?: string;
  }[] = [];
  const value: Record<string, unknown> = { ...input.value };

  for (const spec of SET_LIST_SPECS) {
    if (!included.has(spec.section)) continue;
    const raw = readPath(value, spec.path);
    if (!Array.isArray(raw)) continue;
    for (const [index, item] of raw.entries()) {
      const field = `${spec.path.join(".")}[${String(index)}]`;
      const id = knownId(item);
      if (id !== undefined) {
        // Q-14: a `set` form may carry a stored identifier forward, but it may
        // not revive one that is historic and no longer stored: that would make
        // one identifier name two different contents across revisions.
        if (!baseIds.includes(id) && input.historic.includes(id)) {
          failures.push(
            failure(
              "change.ref.unresolved",
              `${field}.id`,
              `the identifier ${id} is historic but no longer stored; existing identifiers: ${baseIds.join(", ")}`,
            ),
          );
          continue;
        }
        for (const issue of identifierViolations(id, input.grammar, `${field}.id`)) {
          failures.push(failure(issue.code, issue.field, issue.detail));
        }
        if (seen.has(id)) {
          failures.push(
            failure("change.id.duplicate", `${field}.id`, `${id} is stored more than once`),
          );
        }
        seen.add(id);
        if (!existing.includes(id)) existing.push(id);
        if (!allocationExisting.includes(id)) allocationExisting.push(id);
        continue;
      }
      const alias = aliasOf(item);
      if (alias !== undefined && !ALIAS_TOKEN.test(alias)) {
        failures.push(failure("change.schema.invalid", `${field}.alias`, "the alias is a token"));
      }
      const scope = scopeOf(item);
      creations.push({
        prefix: spec.prefix,
        ...(alias === undefined ? {} : { alias }),
        ...(scope === undefined ? {} : { scope }),
      });
    }
  }

  if (failures.length > 0) return { failures };
  const allocated = allocateIdentifiers({
    grammar: input.grammar,
    existing: allocationExisting,
    creations,
    idempotencyKey: input.idempotencyKey,
  });
  if (!allocated.ok) return { failures: allocated.failures };
  const allocations = [...allocated.mapping.allocations];
  const aliases = { ...allocated.mapping.aliases };
  const pendingSteps: PendingStep[] = [];
  const groups = storedStepGroups(readPath(input.stored ?? {}, ["work", "phases"]));
  mergeStepGroups(groups, historicStepGroups(input.historic));
  const stepFacts: StepIdentifierFacts = {
    stored: new Set(baseIds),
    historic: new Set(input.historic),
  };
  const formStepIds: string[] = [];
  let creationIndex = 0;

  for (const spec of SET_LIST_SPECS) {
    if (!included.has(spec.section)) continue;
    const list = readPath(value, spec.path);
    if (!Array.isArray(list)) continue;
    for (const [index, item] of list.entries()) {
      const field = `${spec.path.join(".")}[${String(index)}]`;
      let phase = item;
      if (knownId(item) === undefined) {
        const allocation = allocations[creationIndex];
        creationIndex += 1;
        if (allocation === undefined) {
          failures.push(failure("change.schema.invalid", field, "an item was not allocated"));
          continue;
        }
        phase = withId(stripAllocationFields(item), allocation.id);
        list[index] = phase;
      }
      if (spec.section !== "work" || !isRecord(phase)) continue;
      const parent = knownId(phase);
      if (parent === undefined) continue;
      collectStepRequests(
        phase,
        parent,
        groups,
        field,
        failures,
        pendingSteps,
        stepFacts,
        formStepIds,
      );
    }
    writePath(value, spec.path, list);
  }
  if (failures.length > 0) return { failures };

  if (pendingSteps.length > 0) {
    const steps = allocateIdentifiers({
      grammar: input.grammar,
      existing: [
        ...new Set([
          ...allocationExisting,
          ...existing,
          ...allocations.map((allocation) => allocation.id),
          // S-5: the form's own step identifiers are existing facts to the
          // allocator, so it never lands one identifier twice.
          ...formStepIds,
        ]),
      ],
      creations: [],
      steps: pendingSteps.map(({ parent, group }) => ({ parent, group })),
      idempotencyKey: input.idempotencyKey,
    });
    if (!steps.ok) return { failures: steps.failures };
    allocations.push(...steps.mapping.allocations);
    pendingSteps.forEach((pending, index) => {
      const step = steps.mapping.allocations[index];
      if (step !== undefined) pending.step.id = step.id;
    });
  }

  return {
    value: substituteAliases(value, aliases) as Record<string, unknown>,
    mapping: { idempotencyKey: input.idempotencyKey, allocations, aliases },
  };
};

/** The section a verb writes when the invocation names none. */
export const contractSectionsOf = (request: ContractWriteRequest): readonly ContractSection[] => {
  if (request.verb === "classify") return ["flags"];
  if (request.verb === "path-sync") return ["work"];
  if (request.verb === "revise" && request.form?.sections !== undefined) {
    const written: ContractSection[] = [];
    for (const entry of request.form.sections) {
      if (
        (CONTRACT_SECTIONS as readonly string[]).includes(entry.section) &&
        !written.includes(entry.section as ContractSection)
      ) {
        written.push(entry.section as ContractSection);
      }
    }
    return written;
  }
  if (request.section !== undefined) {
    return (CONTRACT_SECTIONS as readonly string[]).includes(request.section)
      ? [request.section as ContractSection]
      : [];
  }
  return CONTRACT_AUTHOR_SECTIONS;
};

/** The roles that may call the bounded path-sync verb (GH-526 DEC-03). */
const CONTRACT_PATH_SYNC_ROLES: readonly ChangeWriterRole[] = ["contract-author", "coder"];

/** The recorded lint gate identity the path-sync --from-diff trigger reads. */
const PATH_SYNC_LINT_GATE_SET = "change.lint.v1";

/** The two path-failure reasons --from-diff may reconcile. */
const PATH_SYNC_LINT_REASONS = ["change.paths.unmodified", "change.paths.out-of-scope"] as const;

/** The bounded walk of commits touching an added path (DEC-06). */
const PATH_ATTRIBUTION_WALK_LIMIT = 20;

/** The closed key set a revise form accepts (GH-628 API-01). */
const REVISE_FORM_KEYS = ["section", "sections", "list", "item", "items", "supersedes"] as const;

/** The closed key set one `sections` entry accepts (GH-628 API-01). */
const SECTION_EDIT_KEYS = ["section", "list", "item", "items", "supersedes"] as const;

/** The accepted section keys rendered once for refusal summaries (GH-628 API-02). */
const ACCEPTED_SECTION_KEYS_TEXT = CONTRACT_SECTIONS.join(", ");

/** One write form: the decoded `--from-file` value. */
export type ContractWriteForm = {
  readonly section?: string;
  readonly sections?: readonly {
    readonly section: string;
    readonly list?: string;
    readonly item?: unknown;
    readonly items?: readonly unknown[];
    readonly supersedes?: string;
  }[];
  readonly list?: string;
  readonly item?: unknown;
  readonly items?: readonly unknown[];
  readonly supersedes?: string;
  readonly document?: unknown;
  /** The one existing phase a path-sync names (GH-526 DEC-03). */
  readonly phase?: string;
  /** The compact path entries a path-sync adds. */
  readonly add?: readonly unknown[];
  /** The compact path entries a path-sync removes. */
  readonly remove?: readonly unknown[];
};

/** The evidence a classification cites (DEC-17). */
export type ContractClassifyEvidence = {
  readonly hasVfact: (changeRef: string, id: string) => boolean;
  readonly hasOwnerAnswer: (changeRef: string, flag: string) => boolean;
};

/** One contract write. Every dependency is injected; nothing is ambient. */
export type ContractWriteRequest = {
  readonly changeRef: string;
  readonly role: ChangeWriterRole;
  readonly verb: ContractWriteVerb;
  readonly idempotencyKey: string;
  readonly generatedBy: string;
  readonly expectedRevision?: number;
  readonly expectedGeneration?: string;
  readonly section?: string;
  readonly itemId?: string;
  readonly reason?: string;
  readonly finding?: string;
  readonly confirm?: readonly string[];
  readonly remove?: readonly string[];
  readonly form?: ContractWriteForm;
  /** The path-sync mode flag: absent or false reads the --from-file form. */
  readonly fromDiff?: boolean;
};

/** The runtime the contract write consumes. */
export type ContractWriteRuntime = {
  readonly store: ContractFileStore;
  readonly repository: ChangeRepositoryPort;
  readonly yaml: ContractYamlPort;
  readonly grammar: ChangeRegisterGrammar;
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
    /**
     * The event key of the last applied write of one kind: the receipt a
     * classification replay reads (F-6, N-3). `set`, `add` and `revise` use the
     * applied-key membership instead: a retried write after a later one replays.
     */
    readonly lastAppliedEventKey: (folder: string, kind: CapsuleEventKind) => string | undefined;
    /**
     * The payload of one applied event (F-10, Q-7): a replay returns the
     * allocations the applied event carries instead of re-deriving them from a
     * compacted document, and the history is read above the current document.
     * Required: a composition can no longer silently omit the read and fall back
     * to the current document alone.
     */
    readonly eventPayload: (
      folder: string,
      eventKey: string,
    ) => Readonly<Record<string, unknown>> | undefined;
  };
  readonly milestone?: ContractMilestoneExpectation;
  readonly evidence?: ContractClassifyEvidence;
  /** The tool identity the write's message context carries; absent reads the product default. */
  readonly messageMeta?: () => MessageMeta;
  /** The operation timestamp the write's message context carries; absent leaves the timestamp unset. */
  readonly nowIso?: () => string;
  /** The delivered secret scan over one persisted string; true means a hit. */
  readonly secretScan?: (value: string) => boolean;
  /**
   * The command policy the whole-file validation applies to every cited command
   * (F-6, AC-F6-1). Absent skips the hook; the production composition supplies
   * the merge-base allowlist and the worktree, so a write cannot persist a
   * command the policy refuses.
   */
  readonly commandPolicy?: ContractCommandPolicyFacts;
  /**
   * The gate names compaction recognises (F-18, rule 3): an inline verify
   * command whose argv is exactly a declared gate compacts to a gate citation.
   * Absent compacts every inline command to a definition.
   */
  readonly gateNames?: readonly string[];
  /**
   * Whether one declared path is an existing directory in the worktree (GH-526
   * API-4). Absent skips only the bare-directory trailing-slash check; the PH-00,
   * phase-title and projected-plan invariants still run.
   */
  readonly pathIsDirectory?: (path: string) => boolean;
  /**
   * The offline reverse-index facts the write-time impact gate consults
   * (GH-544 DEC-03). Absent skips only this check; a set or revise write
   * refuses an undeclared, unanswered pin with `change.impact.undeclared`.
   */
  readonly impact?: ImpactFacts;
  /** The changed paths of the committed diff (path-sync --from-diff). */
  readonly diff?: readonly string[];
  /** The deleted paths of the committed diff (path-sync --from-diff). */
  readonly deletedPaths?: readonly string[];
  /** The merge-base surface-map read (path-sync --from-diff). */
  readonly surfaceMap?: SurfaceMapRead;
  /** The owner-signed flags the surface-map rule reads. */
  readonly signedFlags?: readonly string[];
  /** The capsule events, read for the latest recorded lint outcome. */
  readonly events?: readonly CapsuleEvent[];
  /** The current HEAD SHA. */
  readonly headSha?: string;
  /** The ordered commit messages touching one path, newest-first. */
  readonly pathCommitMessages?: (path: string) => readonly string[] | undefined;
  /**
   * The bounded ordered per-path commit read for path-sync --from-diff. The
   * write reads only candidate added paths after its trigger passes; a failed
   * read is disclosed in the revision reason and falls back to the last phase.
   */
  readonly readPathCommitMessages?: (path: string) => Promise<{
    readonly messages?: readonly string[];
    readonly failure?: string;
  }>;
};

/** The successful write's report: the transaction's facts plus the write's own. */
export type ContractWriteReport = {
  readonly changeRef: string;
  readonly file: string;
  readonly commitSha?: string;
  readonly revisionBefore: number;
  readonly revisionAfter: number;
  readonly generationBefore: string;
  readonly generationAfter: string;
  readonly idempotencyKey: string;
  readonly lintVerdict: "clean";
  readonly replayed: boolean;
  readonly role: ChangeWriterRole;
  readonly sections: readonly string[];
  readonly nextCommand: string;
  readonly allocations: readonly {
    readonly prefix: string;
    readonly id: string;
  }[];
  readonly aliases: Readonly<Record<string, string>>;
};

/** One refusal: one declared code, the observed value, the existing ids, the next command. */
export type ContractWriteRefusal = {
  readonly ok: false;
  readonly code: string;
  readonly detail: string;
  readonly field?: string;
  readonly observedRevision?: number;
  readonly observedGeneration?: string;
  readonly existing?: readonly string[];
  readonly finding?: string;
  readonly nextCommand: string;
  readonly writtenBytes: 0;
};

/** The write outcome. */
export type ContractWriteOutcome =
  | { readonly ok: true; readonly report: ContractWriteReport; readonly document: ContractDocument }
  | ContractWriteRefusal;

/** The deterministic mechanical finding the envelope returns (DM-4). */
export const mechanicalFinding = (input: {
  readonly check: string;
  readonly subject: string;
  readonly section: string;
}): string => {
  const digest = deriveCapsuleEventKey([input.check, input.subject, input.section]);
  const value = (Number.parseInt(digest.slice(0, 4), 16) % 89) + 1;
  return `RFIND-${String(value).padStart(2, "0")}`;
};

const refusal = (
  code: string,
  detail: string,
  nextCommand: string,
  extra: Partial<
    Pick<
      ContractWriteRefusal,
      "field" | "observedRevision" | "observedGeneration" | "existing" | "finding"
    >
  > = {},
): ContractWriteRefusal => ({ ok: false, code, detail, nextCommand, writtenBytes: 0, ...extra });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const line = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 && !value.includes("\n") ? value : undefined;

/** The list a section's items live in (the form may name a second list). */
export const contractListPath = (
  section: ContractSection,
  list: string | undefined,
): readonly string[] | undefined => {
  if (section === "criteria" || section === "facts") return [section];
  if (section === "decisions") {
    if (list === "openQuestions") return ["decisions", "openQuestions"];
    return ["decisions", "taken"];
  }
  if (section === "proofs") {
    if (list === "tests") return ["proofs", "tests"];
    return ["proofs", "obligations"];
  }
  if (section === "work") return ["work", "phases"];
  if (section === "flags") {
    if (list === "risks") return ["flags", "risks"];
    return ["flags", "active"];
  }
  if (section === "goal") {
    if (list === "interfaces") return ["goal", "scope", "interfaces"];
    return ["goal", "nonGoals"];
  }
  return undefined;
};

/** The prefix a section's created items carry. */
export const contractSectionPrefix = (
  section: ContractSection,
  list: string | undefined,
): string | undefined => {
  if (section === "criteria") return "AC";
  if (section === "facts") return "VFACT";
  if (section === "decisions") return list === "openQuestions" ? "OQ" : "DEC";
  if (section === "proofs") return list === "tests" ? "TC" : "PROOF";
  if (section === "work") return "PH";
  if (section === "flags") return list === "risks" ? "RSK" : undefined;
  if (section === "goal") return list === "interfaces" ? "API" : "NG";
  return undefined;
};

const readPath = (root: unknown, path: readonly string[]): unknown => {
  let current = root;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
};

const writePath = (
  root: Record<string, unknown>,
  path: readonly string[],
  value: unknown,
): void => {
  let current = root;
  for (const [index, key] of path.entries()) {
    if (index === path.length - 1) {
      current[key] = value;
      return;
    }
    const next = current[key];
    if (!isRecord(next)) current[key] = {};
    const child = current[key];
    if (!isRecord(child)) return;
    current = child;
  }
};

/** Every stored identifier of a change-local kind, in document order. */
export const collectContractIdentifiers = (document: ContractDocument): readonly string[] => {
  const ids: string[] = [];
  const push = (value: unknown): void => {
    if (!isRecord(value)) return;
    const id = line(value.id);
    if (id !== undefined) ids.push(id);
  };
  for (const criterion of document.criteria) push(criterion);
  for (const fact of document.facts) push(fact);
  for (const decision of document.decisions.taken) push(decision);
  for (const question of document.decisions.openQuestions) push(question);
  for (const obligation of document.proofs.obligations) push(obligation);
  for (const test of document.proofs.tests) push(test);
  for (const phase of document.work.phases) {
    push(phase);
    // N-13: the tool mints step identifiers, so `contract ids` prints them too.
    for (const step of phase.steps) push(step);
  }
  for (const risk of document.flags.risks) push(risk);
  for (const nonGoal of document.goal.nonGoals) push(nonGoal);
  for (const item of document.goal.scope.interfaces) push(item);
  return ids;
};

/**
 * Resolve every in-document reference a write can store (F-16): the obligation's
 * criterion and test, the phase's criteria and dependencies, the step's phase
 * and citations, and every cited command. A write never persists a dangling
 * reference and reports `clean` without one.
 */
const resolveContractReferences = (document: ContractDocument): readonly ContractFailure[] => {
  const failures: ContractFailure[] = [];
  const criteria = new Set(document.criteria.map((criterion) => criterion.id));
  const tests = new Set(document.proofs.tests.map((test) => test.id));
  const phases = new Set(document.work.phases.map((phase) => phase.id));
  const commands = new Set((document.work.commands ?? []).map((definition) => definition.name));
  const known = new Set(collectContractIdentifiers(document));
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    const field = `proofs.obligations[${String(index)}]`;
    if (!criteria.has(obligation.criterion)) {
      failures.push(
        failure(
          "change.ref.unresolved",
          `${field}.criterion`,
          `${obligation.criterion} is not a declared criterion`,
        ),
      );
    }
    if (obligation.test !== undefined && !tests.has(obligation.test)) {
      failures.push(
        failure(
          "change.ref.unresolved",
          `${field}.test`,
          `${obligation.test} is not a declared test`,
        ),
      );
    }
    const command = obligation.command;
    if (command !== undefined && command.kind === "cite" && !commands.has(command.name)) {
      failures.push(
        failure(
          "change.ref.unresolved",
          `${field}.command.cite`,
          `${command.name} is not a declared command`,
        ),
      );
    }
  }
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    const field = `work.phases[${String(phaseIndex)}]`;
    for (const [index, cited] of phase.criteria.entries()) {
      if (criteria.has(cited)) continue;
      failures.push(
        failure(
          "change.ref.unresolved",
          `${field}.criteria[${String(index)}]`,
          `${cited} is not a declared criterion`,
        ),
      );
    }
    for (const [index, dependency] of phase.dependsOn.entries()) {
      if (phases.has(dependency)) continue;
      failures.push(
        failure(
          "change.ref.unresolved",
          `${field}.dependsOn[${String(index)}]`,
          `${dependency} is not a declared phase`,
        ),
      );
    }
    for (const [index, slot] of phase.verify.entries()) {
      if (slot.kind !== "cite" || commands.has(slot.name)) continue;
      failures.push(
        failure(
          "change.ref.unresolved",
          `${field}.verify[${String(index)}].cite`,
          `${slot.name} is not a declared command`,
        ),
      );
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      const stepField = `${field}.steps[${String(stepIndex)}]`;
      if (!step.id.startsWith(`${phase.id}-S`)) {
        failures.push(
          failure("change.ref.unresolved", `${stepField}.id`, `${step.id} names no phase`),
        );
      }
      for (const [index, cited] of (step.cites ?? []).entries()) {
        if (known.has(cited)) continue;
        failures.push(
          failure(
            "change.ref.unresolved",
            `${stepField}.cites[${String(index)}]`,
            `${cited} resolves to nothing`,
          ),
        );
      }
      for (const [index, slot] of step.verify.entries()) {
        if (slot.kind !== "cite" || commands.has(slot.name)) continue;
        failures.push(
          failure(
            "change.ref.unresolved",
            `${stepField}.verify[${String(index)}].cite`,
            `${slot.name} is not a declared command`,
          ),
        );
      }
    }
  }
  return failures;
};

const failure = (code: string, field: string, detail: string): ContractFailure => ({
  code: code as ContractFailure["code"],
  field,
  detail,
});

/** The write form's own shape, refused before anything is merged. */
export const parseContractWriteForm = (
  value: unknown,
  verb?: ContractWriteVerb,
):
  | { readonly ok: true; readonly form: ContractWriteForm }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] } => {
  if (value === undefined) return { ok: true, form: {} };
  if (!isRecord(value)) {
    return {
      ok: false,
      failures: [failure("change.schema.invalid", "form", "the form is a mapping")],
    };
  }
  const failures: ContractFailure[] = [];
  if (verb === "revise") {
    for (const key of Object.keys(value)) {
      if (!(REVISE_FORM_KEYS as readonly string[]).includes(key)) {
        failures.push(
          failure(
            "change.schema.invalid",
            `form.${key}`,
            `the revise form key ${key} is not declared; accepted revise form keys: ${REVISE_FORM_KEYS.join(", ")}`,
          ),
        );
      }
    }
  }
  const section = value.section === undefined ? undefined : line(value.section);
  if (value.section !== undefined && section === undefined) {
    failures.push(
      failure("change.schema.invalid", "form.section", "expected a one-line section id"),
    );
  } else if (
    verb === "revise" &&
    section !== undefined &&
    !(CONTRACT_SECTIONS as readonly string[]).includes(section)
  ) {
    failures.push(
      failure(
        "change.schema.invalid",
        "form.section",
        `the section ${section} is not declared; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`,
      ),
    );
  }
  const list = value.list === undefined ? undefined : line(value.list);
  if (value.list !== undefined && list === undefined) {
    failures.push(failure("change.schema.invalid", "form.list", "expected a one-line list name"));
  }
  const supersedes = value.supersedes === undefined ? undefined : line(value.supersedes);
  if (value.supersedes !== undefined && supersedes === undefined) {
    failures.push(
      failure("change.schema.invalid", "form.supersedes", "expected a one-line identifier"),
    );
  }
  let items: readonly unknown[] | undefined;
  if (value.items !== undefined) {
    if (!Array.isArray(value.items)) {
      failures.push(failure("change.schema.invalid", "form.items", "expected a list"));
    } else {
      items = value.items;
    }
  }
  const phase = value.phase === undefined ? undefined : line(value.phase);
  if (value.phase !== undefined && phase === undefined) {
    failures.push(failure("change.schema.invalid", "form.phase", "expected a one-line phase id"));
  }
  const addList = (name: "add" | "remove"): readonly unknown[] | undefined => {
    const raw = value[name];
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) {
      failures.push(failure("change.schema.invalid", `form.${name}`, "expected a list"));
      return undefined;
    }
    return raw;
  };
  const add = addList("add");
  const remove = addList("remove");
  let sections:
    | readonly {
        readonly section: string;
        readonly list?: string;
        readonly item?: unknown;
        readonly items?: readonly unknown[];
        readonly supersedes?: string;
      }[]
    | undefined;
  if (value.sections !== undefined) {
    if (!Array.isArray(value.sections)) {
      failures.push(failure("change.schema.invalid", "form.sections", "expected a list"));
    } else if (value.sections.length === 0) {
      failures.push(
        failure(
          "change.schema.invalid",
          "form.sections",
          "the sections list must carry at least one section edit",
        ),
      );
    } else {
      const parsedSections: {
        readonly section: string;
        readonly list?: string;
        readonly item?: unknown;
        readonly items?: readonly unknown[];
        readonly supersedes?: string;
      }[] = [];
      for (const [index, raw] of value.sections.entries()) {
        const field = `form.sections[${String(index)}]`;
        if (!isRecord(raw)) {
          failures.push(failure("change.schema.invalid", field, "expected a section edit mapping"));
          continue;
        }
        if (verb === "revise") {
          for (const key of Object.keys(raw)) {
            if (!(SECTION_EDIT_KEYS as readonly string[]).includes(key)) {
              failures.push(
                failure(
                  "change.schema.invalid",
                  `${field}.${key}`,
                  `the section edit key ${key} is not declared; accepted section edit keys: ${SECTION_EDIT_KEYS.join(", ")}`,
                ),
              );
            }
          }
        }
        const entrySection = raw.section === undefined ? undefined : line(raw.section);
        if (raw.section === undefined) {
          if (verb === "revise") {
            failures.push(
              failure(
                "change.schema.invalid",
                `${field}.section`,
                `the section edit names no section; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`,
              ),
            );
          }
        } else if (entrySection === undefined) {
          failures.push(
            failure("change.schema.invalid", `${field}.section`, "expected a one-line section id"),
          );
        } else if (
          verb === "revise" &&
          !(CONTRACT_SECTIONS as readonly string[]).includes(entrySection)
        ) {
          failures.push(
            failure(
              "change.schema.invalid",
              `${field}.section`,
              `the section ${entrySection} is not declared; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`,
            ),
          );
        }
        const entryList = raw.list === undefined ? undefined : line(raw.list);
        if (raw.list !== undefined && entryList === undefined) {
          failures.push(
            failure("change.schema.invalid", `${field}.list`, "expected a one-line list name"),
          );
        }
        const entrySupersedes = raw.supersedes === undefined ? undefined : line(raw.supersedes);
        if (raw.supersedes !== undefined && entrySupersedes === undefined) {
          failures.push(
            failure(
              "change.schema.invalid",
              `${field}.supersedes`,
              "expected a one-line identifier",
            ),
          );
        }
        let entryItems: readonly unknown[] | undefined;
        if (raw.items !== undefined) {
          if (!Array.isArray(raw.items)) {
            failures.push(failure("change.schema.invalid", `${field}.items`, "expected a list"));
          } else {
            entryItems = raw.items;
          }
        }
        if (entrySection !== undefined) {
          parsedSections.push({
            section: entrySection,
            ...(entryList === undefined ? {} : { list: entryList }),
            ...(raw.item === undefined ? {} : { item: raw.item }),
            ...(entryItems === undefined ? {} : { items: entryItems }),
            ...(entrySupersedes === undefined ? {} : { supersedes: entrySupersedes }),
          });
        }
      }
      sections = parsedSections;
    }
  }
  if (verb === "revise" && value.sections !== undefined) {
    const mixed = (["section", "list", "item", "items", "supersedes"] as const).filter(
      (key) => value[key] !== undefined,
    );
    if (mixed.length > 0) {
      failures.push(
        failure(
          "change.schema.invalid",
          "form.sections",
          `the sections form cannot be combined with top-level ${mixed.join(", ")}; accepted revise shapes: sections entries {section, list, item, items, supersedes}, or the single-section form with section, list, item, items, supersedes`,
        ),
      );
    }
  }
  if (failures.length > 0) return { ok: false, failures };
  return {
    ok: true,
    form: {
      ...(section === undefined ? {} : { section }),
      ...(sections === undefined ? {} : { sections }),
      ...(list === undefined ? {} : { list }),
      ...(supersedes === undefined ? {} : { supersedes }),
      ...(value.item === undefined ? {} : { item: value.item }),
      ...(items === undefined ? {} : { items }),
      ...(value.document === undefined ? {} : { document: value.document }),
      ...(phase === undefined ? {} : { phase }),
      ...(add === undefined ? {} : { add }),
      ...(remove === undefined ? {} : { remove }),
    },
  };
};

const itemsOf = (form: ContractWriteForm): readonly unknown[] => {
  if (form.items !== undefined) return form.items;
  if (form.item !== undefined) return [form.item];
  return [];
};

const withId = (item: unknown, id: string): Record<string, unknown> =>
  isRecord(item) ? { ...item, id } : { id };

const knownId = (item: unknown): string | undefined => (isRecord(item) ? line(item.id) : undefined);

/** The temporary alias a creation declares in its form (AC-F3-2, F-15). */
const aliasOf = (item: unknown): string | undefined =>
  isRecord(item) ? line(item.alias) : undefined;

/** The declared scope a scoped creation names (F-15). */
const scopeOf = (item: unknown): string | undefined =>
  isRecord(item) ? line(item.scope) : undefined;

/** Strip the form-only allocation fields; a stored item never carries them. */
const stripAllocationFields = (item: unknown): unknown => {
  if (!isRecord(item)) return item;
  const { alias: _alias, scope: _scope, ...rest } = item;
  return rest;
};

/** The alias syntax one write accepts: a token of two or more characters. */
const ALIAS_TOKEN = /^[A-Za-z][A-Za-z0-9-]{1,}$/u;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * Resolve every temporary alias to its allocated identifier, in every string.
 *
 * N-5: an alias is substituted only where it stands as a whole reference — the
 * whole string or delimited by characters outside the alias alphabet — so an
 * alias such as `sync`, `one` or `api` never corrupts prose, a path or a
 * milestone header.
 */
const substituteAliases = (value: unknown, aliases: Readonly<Record<string, string>>): unknown => {
  const entries = Object.entries(aliases);
  if (entries.length === 0) return value;
  const patterns = entries.map(([alias, id]) => ({
    id,
    pattern: new RegExp(`(?<![A-Za-z0-9-])${escapeRegExp(alias)}(?![A-Za-z0-9-])`, "gu"),
  }));
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") {
      return patterns.reduce((text, { pattern, id }) => text.replace(pattern, id), node);
    }
    if (Array.isArray(node)) return node.map(walk);
    if (isRecord(node)) {
      const next: Record<string, unknown> = {};
      for (const key of Object.keys(node)) next[key] = walk(node[key]);
      return next;
    }
    return node;
  };
  return walk(value);
};

/** The next free step group for a parent over the stored and batch steps. */
const nextStepGroup = (_parent: string, used: readonly number[]): number =>
  used.length === 0 ? 1 : Math.max(...used) + 1;

/** The next allowed command a write or a refusal prints (AC-F2-7). */
export const contractNextCommand = (input: {
  readonly verb: ContractWriteVerb;
  readonly changeRef: string;
}): string =>
  input.verb === "classify"
    ? `contract show ${input.changeRef}`
    : `contract ids ${input.changeRef}`;

type MutationResult =
  | {
      readonly ok: true;
      readonly document: ContractDocument;
      readonly mapping: ContractIdentifierMapping;
      readonly sections: readonly string[];
      readonly event: {
        readonly kind: CapsuleEventKind;
        readonly payload: Readonly<Record<string, unknown>>;
      };
    }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] };

const emptyDocumentValue = (input: {
  readonly changeRef: string;
  readonly generatedBy: string;
  readonly title: string;
  readonly kind: string;
  readonly milestone?: string;
}): Record<string, unknown> => ({
  schemaVersion: "change.contract.v1",
  changeRef: input.changeRef,
  revision: 1,
  generatedBy: input.generatedBy,
  title: input.title,
  kind: input.kind,
  ...(input.milestone === undefined ? {} : { milestone: input.milestone }),
  goal: { statement: input.title, docs: "none", scope: { in: [], interfaces: [] }, nonGoals: [] },
  criteria: [],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: { phases: [] },
  flags: { active: [], removed: [], risks: [] },
});

/** Merge one section of the form into the plain document value. */
const mergeSource = (request: ContractWriteRequest): unknown => {
  const form = request.form ?? {};
  if (request.verb === "set") return form.document ?? form.item ?? undefined;
  return undefined;
};

/**
 * Refuse a form-carried PH-00 before add/revise unknown-identifier handling can
 * mask it (GH-526 AC-01). The field is the form item's `work.phases[i].id`.
 */
const formPhaseIdentifierFailure = (request: ContractWriteRequest): ContractFailure | undefined => {
  if (request.verb === "set") {
    if (request.section !== undefined && request.section !== "work") return undefined;
    const source = mergeSource(request);
    if (!isRecord(source)) return undefined;
    const work = source.work;
    if (!isRecord(work) || !Array.isArray(work.phases)) return undefined;
    for (const [index, item] of work.phases.entries()) {
      if (!isRecord(item)) continue;
      const id = line(item.id);
      if (id === undefined) continue;
      const violation = phaseIdentifierViolation(id);
      if (violation !== undefined) {
        return failure("change.schema.invalid", `work.phases[${String(index)}].id`, violation);
      }
    }
    return undefined;
  }
  if (request.verb !== "add" && request.verb !== "revise") return undefined;
  if (request.verb === "revise" && request.form?.sections !== undefined) {
    for (const entry of request.form.sections) {
      if (entry.section !== "work") continue;
      const incoming = itemsOf(entry);
      for (const [index, item] of incoming.entries()) {
        if (!isRecord(item)) continue;
        const id = line(item.id);
        if (id === undefined) continue;
        const violation = phaseIdentifierViolation(id);
        if (violation !== undefined) {
          return failure("change.schema.invalid", `work.phases[${String(index)}].id`, violation);
        }
      }
      if (entry.supersedes !== undefined) {
        const violation = phaseIdentifierViolation(entry.supersedes);
        if (violation !== undefined) {
          return failure("change.schema.invalid", "work.phases[0].id", violation);
        }
      }
    }
    return undefined;
  }
  if (request.section !== "work") return undefined;
  const form = request.form ?? {};
  const incoming = itemsOf(form);
  for (const [index, item] of incoming.entries()) {
    if (!isRecord(item)) continue;
    const id = line(item.id);
    if (id === undefined) continue;
    const violation = phaseIdentifierViolation(id);
    if (violation !== undefined) {
      return failure("change.schema.invalid", `work.phases[${String(index)}].id`, violation);
    }
  }
  const updateId = request.itemId ?? form.supersedes;
  if (updateId !== undefined) {
    const violation = phaseIdentifierViolation(updateId);
    if (violation !== undefined) {
      return failure("change.schema.invalid", "work.phases[0].id", violation);
    }
  }
  return undefined;
};

const lowerFirst = (value: string): string =>
  value.length === 0 ? value : `${value.charAt(0).toLowerCase()}${value.slice(1)}`;

/** The derived phase commit-subject rule and its UTF-16 title bound (GH-526 AC-04). */
const phaseTitleBoundViolation = (
  phaseId: string,
  title: string,
  changeRef: string,
): string | undefined => {
  const type = commitTypeForPhase(phaseId);
  const trimmed = title.trim();
  const maxTitle = COMMIT_MAX_SUBJECT_CHARS - 4 - type.length - changeRef.length;
  const bound =
    `${String(maxTitle)} UTF-16 code units (68 - type.length(${String(type.length)}) - changeRef.length(${String(changeRef.length)})) ` +
    `for ${type} (${String(COMMIT_MAX_SUBJECT_CHARS)}-code-unit subject cap)`;
  const grammar = phaseTitleViolation(title);
  if (grammar !== undefined) {
    return `${grammar}; the maximum phase title length is ${bound}`;
  }
  const subject = `${type}(${changeRef}): ${lowerFirst(trimmed)}`;
  if (trimmed.length <= maxTitle && subject.length <= COMMIT_MAX_SUBJECT_CHARS) {
    return undefined;
  }
  return (
    `the phase title is ${String(trimmed.length)} UTF-16 code units and the derived phase commit subject ` +
    `'${subject}' is ${String(subject.length)} UTF-16 code units, exceeding the ${String(COMMIT_MAX_SUBJECT_CHARS)}-code-unit cap; ` +
    `the maximum phase title length is ${bound}`
  );
};

/** A bare directory path without a trailing slash is refused (GH-526 AC-03). */
const pathDirectoryFailure = (
  path: string,
  field: string,
  pathIsDirectory: ((path: string) => boolean) | undefined,
): ContractFailure | undefined => {
  if (pathIsDirectory === undefined) return undefined;
  const trimmed = path.trim();
  if (
    trimmed.length === 0 ||
    trimmed.endsWith("/") ||
    trimmed.includes("*") ||
    trimmed.includes("?")
  ) {
    return undefined;
  }
  if (!pathIsDirectory(trimmed)) return undefined;
  return failure(
    "change.schema.invalid",
    field,
    `the declared path ${trimmed} is a directory; a directory path must end with a trailing slash (${trimmed}/)`,
  );
};

/** The stored path string of one compact entry, or undefined when it is malformed. */
const storedPathText = (entry: unknown): string | undefined => {
  if (typeof entry === "string") return entry;
  return isRecord(entry) ? line(entry.path) : undefined;
};

/** Validate one compact path-sync entry and return its path. */
const compactPathEntryPath = (
  entry: unknown,
  field: string,
):
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly failure: ContractFailure } => {
  if (typeof entry === "string") {
    const path = line(entry);
    return path === undefined
      ? {
          ok: false,
          failure: failure("change.schema.invalid", field, "a path is a non-empty one-line string"),
        }
      : { ok: true, path };
  }
  if (!isRecord(entry)) {
    return {
      ok: false,
      failure: failure(
        "change.schema.invalid",
        field,
        "expected a path or a compact path entry {path, access?, edit?}",
      ),
    };
  }
  for (const key of Object.keys(entry)) {
    if (key !== "path" && key !== "access" && key !== "edit") {
      return {
        ok: false,
        failure: failure("change.schema.invalid", `${field}.${key}`, "undeclared field"),
      };
    }
  }
  const path = line(entry.path);
  if (path === undefined) {
    return {
      ok: false,
      failure: failure("change.schema.invalid", `${field}.path`, "expected a one-line path"),
    };
  }
  if ("access" in entry) {
    if (
      typeof entry.access !== "string" ||
      !(CONTRACT_ACCESS_VALUES as readonly string[]).includes(entry.access)
    ) {
      return {
        ok: false,
        failure: failure(
          "change.schema.invalid",
          `${field}.access`,
          `expected one of ${CONTRACT_ACCESS_VALUES.join(", ")}`,
        ),
      };
    }
    if (entry.access === CONTRACT_DEFAULT_ACCESS) {
      return {
        ok: false,
        failure: failure(
          "change.schema.invalid",
          `${field}.access`,
          "a redundant default; a bare path already means write",
        ),
      };
    }
  }
  if ("edit" in entry) {
    if (
      typeof entry.edit !== "string" ||
      !(CONTRACT_EDIT_VALUES as readonly string[]).includes(entry.edit)
    ) {
      return {
        ok: false,
        failure: failure(
          "change.schema.invalid",
          `${field}.edit`,
          `expected one of ${CONTRACT_EDIT_VALUES.join(", ")}`,
        ),
      };
    }
    if (entry.edit === CONTRACT_DEFAULT_EDIT) {
      return {
        ok: false,
        failure: failure(
          "change.schema.invalid",
          `${field}.edit`,
          "a redundant default; a bare path already means modify",
        ),
      };
    }
  }
  return { ok: true, path };
};

/** One pure write-time invariant validator for set, add, revise and path-sync (DEC-02). */
const writeInvariantViolation = (
  document: ContractDocument,
  request: ContractWriteRequest,
  pathIsDirectory: ((path: string) => boolean) | undefined,
): ContractFailure | undefined => {
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    const issue = obligationGuardIssues(obligation, `proofs.obligations[${String(index)}]`)[0];
    if (issue !== undefined) {
      return failure(issue.code, issue.field, issue.detail);
    }
  }
  const acceptanceInput = acceptancePhaseOrderInputOf(document);
  const acceptanceViolation =
    acceptancePhaseOrderViolation(acceptanceInput) ?? acceptanceTestPathViolation(acceptanceInput);
  if (acceptanceViolation !== undefined) {
    return failure("change.schema.invalid", acceptanceViolation.field, acceptanceViolation.detail);
  }
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    const phaseField = `work.phases[${String(phaseIndex)}]`;
    const idViolation = phaseIdentifierViolation(phase.id);
    if (idViolation !== undefined) {
      return failure("change.schema.invalid", `${phaseField}.id`, idViolation);
    }
    const titleViolation = phaseTitleBoundViolation(phase.id, phase.title, request.changeRef);
    if (titleViolation !== undefined) {
      return failure("change.phase.title.invalid", `${phaseField}.title`, titleViolation);
    }
    for (const [pathIndex, entry] of phase.paths.entries()) {
      const directory = pathDirectoryFailure(
        entry.path,
        `${phaseField}.paths[${String(pathIndex)}].path`,
        pathIsDirectory,
      );
      if (directory !== undefined) return directory;
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      for (const [pathIndex, entry] of (step.paths ?? []).entries()) {
        const directory = pathDirectoryFailure(
          entry.path,
          `${phaseField}.steps[${String(stepIndex)}].paths[${String(pathIndex)}].path`,
          pathIsDirectory,
        );
        if (directory !== undefined) return directory;
      }
    }
  }
  const plan = deriveContractPlan({ changeRef: request.changeRef, work: document.work });
  const validated = validatePlanValue(plan, request.changeRef);
  const first = validated.errors[0];
  if (first === undefined) return undefined;
  const phase = first.phase === undefined ? "" : ` at phase ${String(first.phase)}`;
  const detail = `${first.code}: ${first.field} ${first.problem}${first.detail === undefined ? "" : ` (${first.detail})`}${phase}`;
  return failure("change.schema.invalid", `plan.${first.field}`, detail);
};

/** The optional facts the path-sync --from-diff trigger and attribution read. */
export type PathSyncFromDiffFacts = {
  readonly diff: readonly string[] | undefined;
  readonly deletedPaths: readonly string[] | undefined;
  readonly surfaceMap: SurfaceMapRead | undefined;
  readonly signedFlags: readonly string[] | undefined;
  readonly events: readonly CapsuleEvent[] | undefined;
  readonly headSha: string | undefined;
  readonly pathCommitMessages: ((path: string) => readonly string[] | undefined) | undefined;
  readonly pathCommitFailures: ((path: string) => string | undefined) | undefined;
  readonly impact: ImpactFacts | undefined;
};

type FromDiffRuntimeFacts = PathSyncFromDiffFacts;

/** One path a diff reconciliation adds, with the edit the stored contract records. */
export type DiffAddition = {
  readonly path: string;
  readonly edit: "modify" | "delete";
};

/** The deterministic moved paths one diff reconciliation applies. */
export type DiffMovePlan = {
  readonly removals: readonly string[];
  readonly additions: readonly DiffAddition[];
  readonly writePhases: Map<string, string[]>;
};

/** One added path with the phase the bounded commit walk attributed to it. */
export type DiffAdditionAttribution = DiffAddition & {
  readonly phaseId: string | undefined;
  readonly failure?: string;
};

/** The one clearability evaluation shared by the write trigger and admission. */
export type PathSyncFromDiffEvaluation =
  | {
      readonly clearable: true;
      readonly plan: DiffMovePlan;
      readonly attributedAdditions: readonly DiffAdditionAttribution[];
      readonly reason: string;
    }
  | {
      readonly clearable: false;
      readonly failure: ContractFailure;
      readonly attributionDependent: boolean;
    };

/** The repository-relative change-folder label derived from a folder path. */
const changeFolderRelative = (folder: string): string => {
  const normalized = folder.replaceAll("\\", "/").replace(/\/+$/u, "");
  const marker = "/doc/changes/";
  const index = normalized.lastIndexOf(marker);
  if (index >= 0) return normalized.slice(index + 1);
  if (normalized === "doc/changes" || normalized.startsWith("doc/changes/")) return normalized;
  return normalized;
};

/** Whether a declared folder prefix or glob covers one repository path. */
const coversRepositoryPath = (declared: string, target: string): boolean => {
  if (declared.endsWith("/")) return target.startsWith(declared);
  if (declared.includes("*") || declared.includes("?")) return globToRegExp(declared).test(target);
  return false;
};

/** Whether any changed path equals or lies under one declared path. */
const diffTouchesDeclaredPath = (declared: string, diff: readonly string[]): boolean =>
  diff.some((path) => path === declared || coversRepositoryPath(declared, path));

/** Whether a repository path lies inside the change folder. */
const isInsideChangeFolder = (path: string, folderRelative: string): boolean =>
  folderRelative.length > 0 && (path === folderRelative || path.startsWith(`${folderRelative}/`));

/** Every declared write path with the phases that declare it. */
const declaredWritePathPhases = (document: ContractDocument): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  const add = (path: string, phaseId: string): void => {
    const phases = map.get(path) ?? [];
    if (!phases.includes(phaseId)) phases.push(phaseId);
    map.set(path, phases);
  };
  for (const phase of document.work.phases) {
    for (const entry of phase.paths) {
      if ((entry.access ?? "write") === "write") add(entry.path, phase.id);
    }
    for (const step of phase.steps) {
      for (const entry of step.paths ?? []) {
        if ((entry.access ?? "write") === "write") add(entry.path, phase.id);
      }
    }
  }
  return map;
};

/** The deterministic moved paths one diff reconciliation applies. */
const diffMovePlan = (
  document: ContractDocument,
  diff: readonly string[],
  folderRelative: string,
  deletedPaths: readonly string[] = [],
): DiffMovePlan => {
  const diffPaths = [...new Set(diff)];
  const deleted = new Set(deletedPaths);
  const writePhases = declaredWritePathPhases(document);
  const removals = [...writePhases.keys()]
    .filter((path) => !diffTouchesDeclaredPath(path, diffPaths))
    .sort((left, right) => left.localeCompare(right, "en"));
  const declared = document.work.phases.flatMap((phase) => [
    ...phase.paths,
    ...phase.steps.flatMap((step) => step.paths ?? []),
  ]);
  const additions: DiffAddition[] = diffPaths
    .filter((path) => {
      if (isInsideChangeFolder(path, folderRelative)) return false;
      if (declared.some((entry) => entry.path === path)) return false;
      if (declared.some((entry) => coversRepositoryPath(entry.path, path))) return false;
      return true;
    })
    .sort((left, right) => left.localeCompare(right, "en"))
    .map((path) => ({ path, edit: deleted.has(path) ? "delete" : "modify" }));
  return { removals, additions, writePhases };
};

/** Whether a stored path entry is a write entry removed by diff reconciliation. */
const isRemovedWriteEntry = (entry: unknown, removalSet: ReadonlySet<string>): boolean => {
  const path = storedPathText(entry);
  if (path === undefined || !removalSet.has(path)) return false;
  if (typeof entry === "string") return true;
  if (!isRecord(entry)) return false;
  return entry.access !== "read";
};

/**
 * The first phase a removal set plus its attributed additions would leave with
 * no effective declared path (the net reconciled result, RFIND-33).
 */
const emptiedPhaseOfNetResult = (
  document: ContractDocument,
  removalSet: ReadonlySet<string>,
  attributedAdditions: readonly DiffAdditionAttribution[],
): string | undefined => {
  for (const phase of document.work.phases) {
    const keptPhasePaths = phase.paths.filter(
      (entry) => entry.access === "read" || !removalSet.has(entry.path),
    );
    const keptStepPaths = phase.steps.flatMap((step) =>
      (step.paths ?? []).filter((entry) => entry.access === "read" || !removalSet.has(entry.path)),
    );
    const addedToPhase = attributedAdditions.filter((addition) => addition.phaseId === phase.id);
    if (keptPhasePaths.length + keptStepPaths.length + addedToPhase.length === 0) {
      return phase.id;
    }
  }
  return undefined;
};

/** The phase attributed to one added path by the bounded commit walk. */
const attributedPhaseForPath = (
  path: string,
  document: ContractDocument,
  facts: PathSyncFromDiffFacts,
): { readonly phaseId: string | undefined; readonly failure?: string } => {
  const lastPhase = document.work.phases[document.work.phases.length - 1]?.id;
  const failure = facts.pathCommitFailures?.(path);
  if (failure !== undefined) return { phaseId: lastPhase, failure };
  const phaseIds = new Set(document.work.phases.map((phase) => phase.id));
  const messages = facts.pathCommitMessages?.(path) ?? [];
  for (const message of messages.slice(0, PATH_ATTRIBUTION_WALK_LIMIT)) {
    if (/^Contract-Revision:\s*\S+/mu.test(message)) continue;
    const phase = /^Phase:\s*(PH-[0-9]{2,})\s*$/mu.exec(message)?.[1];
    if (phase !== undefined && phaseIds.has(phase)) return { phaseId: phase };
    const stepPhase = /^Step:\s*(PH-[0-9]{2,})-S[0-9]{2,}\s*$/mu.exec(message)?.[1];
    if (stepPhase !== undefined && phaseIds.has(stepPhase)) return { phaseId: stepPhase };
  }
  return { phaseId: lastPhase };
};

/** The one shared impact-pin sentence (DEC-09), wrapped so this file calls it once. */
const impactPinSentence = (pin: Parameters<typeof impactPinDetail>[0]): string =>
  impactPinDetail(pin);

/** The undeclared, unanswered impact pins of one document over injected facts (DEC-09). */
const undeclaredImpactPins = (
  document: ContractDocument,
  facts: ImpactFacts | undefined,
  plan?: DiffMovePlan,
): ReturnType<typeof evaluateImpactPins> => {
  if (facts === undefined) return [];
  const input = impactInputOf(document);
  if (plan === undefined) return evaluateImpactPins({ ...input, facts });
  // The pin is evaluated on the reconciled draft: declaring the pinning path in
  // this same write clears the pin (RFIND-13).
  const removalSet = new Set(plan.removals);
  const adjusted: { -readonly [K in keyof typeof input]: (typeof input)[K] } = { ...input };
  const paths: { readonly path: string; readonly edit?: string }[] = [];
  for (const phase of document.work.phases) {
    for (const entry of phase.paths) {
      if ((entry.access ?? "write") === "write" && removalSet.has(entry.path)) continue;
      paths.push({ path: entry.path, edit: entry.edit });
    }
    for (const step of phase.steps) {
      for (const entry of step.paths ?? []) {
        if ((entry.access ?? "write") === "write" && removalSet.has(entry.path)) continue;
        paths.push({ path: entry.path, edit: entry.edit });
      }
    }
  }
  for (const addition of plan.additions) paths.push({ path: addition.path, edit: addition.edit });
  adjusted.workPaths = paths;
  return evaluateImpactPins({ ...adjusted, facts });
};

/** The actionable detail one live surface-map finding carries (RFIND-18). */
const mapFindingAction = (
  finding: ReturnType<typeof checkSurfaceMap>["findings"][number],
  ref: string,
): string => {
  if (finding.code === "change.map.protected") {
    return finding.detail.replace("<ref>", ref);
  }
  const pattern =
    typeof finding.identifier === "string" && finding.identifier.length > 0
      ? ` ${finding.identifier}`
      : "";
  return `restore the removed pattern${pattern} or record the owner's sign-off through the owner gate before reconciling`;
};

/** The actionable detail one live impact finding carries (RFIND-18). */
const impactFindingDetail = (pin: Parameters<typeof impactPinDetail>[0], ref: string): string =>
  `${impactPinSentence(pin)}; declare ${pin.path} with \`jaiship contract path-sync ${ref} --from-file --role coder\` or record an impact answer through a contract revise; path-sync --from-diff refuses whole`;

/** The generated revision reason naming every moved path and attributed phase. */
const fromDiffReasonOf = (
  plan: DiffMovePlan,
  attributedAdditions: readonly DiffAdditionAttribution[],
  finding: string | undefined,
): string => {
  const removalParts = plan.removals.map((path) => {
    const phases = plan.writePhases.get(path) ?? [];
    return phases.length === 0 ? `removed ${path}` : `removed ${path} from ${phases.join(",")}`;
  });
  const additionParts = attributedAdditions.map((item) => {
    const edit = item.edit === "delete" ? " (delete)" : "";
    const failure =
      item.failure === undefined ? "" : ` (commit attribution unreadable: ${item.failure})`;
    return `added ${item.path} to ${item.phaseId ?? ""}${edit}${failure}`;
  });
  const generated = `path-sync --from-diff: ${[...removalParts, ...additionParts].join("; ")}`;
  return finding === undefined ? generated : `${generated} (${finding})`;
};

/**
 * The single exported clearability evaluation of path-sync --from-diff
 * (GH-584 DEC-02, DEC-04; RFIND-32). It is the trigger's own evaluation: the
 * recorded path-only lint outcome and head, live surface-map findings, impact
 * pins on the reconciled draft, emptying on the net reconciled phase result
 * after attributed additions, and the generated event payload under the 4 KiB
 * capsule cap. The write trigger and production admission both consume it.
 */
export const evaluatePathSyncFromDiff = (input: {
  readonly changeRef: string;
  readonly document: ContractDocument;
  readonly folderRelative?: string;
  readonly facts: PathSyncFromDiffFacts;
  readonly finding?: string;
}): PathSyncFromDiffEvaluation => {
  const ref = input.changeRef;
  const nextLint = `jaiship lint change ${ref}`;
  const rejected = (
    code: ContractFailure["code"],
    field: string,
    detail: string,
    attributionDependent = false,
  ): PathSyncFromDiffEvaluation => ({
    clearable: false,
    failure: { code, field, detail },
    attributionDependent,
  });
  const lint = recordedPathOnlyLintOutcome({
    events: input.facts.events ?? [],
    gateSet: PATH_SYNC_LINT_GATE_SET,
    pathReasons: PATH_SYNC_LINT_REASONS,
  });
  if (lint.status === "absent") {
    return rejected(
      "change.ref.unresolved",
      "lint",
      `no recorded ${PATH_SYNC_LINT_GATE_SET} gate outcome exists for ${ref}; next: ${nextLint}`,
    );
  }
  if (lint.status === "malformed") {
    return rejected(
      "change.ref.unresolved",
      "lint",
      `the latest recorded lint outcome for ${ref} is malformed; next: ${nextLint}`,
    );
  }
  if (
    lint.headSha === undefined ||
    input.facts.headSha === undefined ||
    lint.headSha !== input.facts.headSha
  ) {
    return rejected(
      "change.ref.unresolved",
      "lint",
      `the latest recorded lint outcome for ${ref} is stale at head ${lint.headSha ?? "<unknown>"} (current head ${input.facts.headSha ?? "<unknown>"}); next: ${nextLint}`,
    );
  }
  if (lint.status === "green") {
    return rejected(
      "change.schema.invalid",
      "paths",
      `the latest recorded lint outcome for ${ref} is green; path-sync --from-diff reconciles only a path-only failure; next: ${nextLint}`,
    );
  }
  if (lint.status === "non-path") {
    if (lint.blockingCode === "change.ref.unresolved") {
      const deleted = new Set(input.facts.deletedPaths ?? []);
      const deletedDeclared = [...declaredWritePathPhases(input.document).keys()]
        .filter((path) => deleted.has(path))
        .sort((left, right) => left.localeCompare(right, "en"));
      if (deletedDeclared.length > 0) {
        return rejected(
          "change.schema.invalid",
          "paths",
          `the latest recorded lint outcome for ${ref} is red at gate ${lint.blockingGateId ?? "gate"} (change.ref.unresolved) for declared write path ${deletedDeclared.join(", ")}, which the diff deleted or renamed; remove or revise it with \`jaiship contract path-sync ${ref} --from-file --role coder\`, and when removing a phase's last path include the replacement add path in the same --from-file form; path-sync --from-diff refuses whole`,
        );
      }
    }
    return rejected(
      "change.schema.invalid",
      "paths",
      `the latest recorded lint outcome for ${ref} is red at gate ${lint.blockingGateId ?? "gate"} (${lint.blockingCode ?? "non-passing verdict"}); path-sync --from-diff reconciles only step paths with ${PATH_SYNC_LINT_REASONS.join(" or ")}; next: ${nextLint}`,
    );
  }
  const diff = input.facts.diff;
  const mapVerdict = checkSurfaceMap({
    read: input.facts.surfaceMap,
    changedPaths: diff ?? [],
    activeFlags: input.document.flags.active,
    signedFlags: input.facts.signedFlags ?? [],
  });
  const mapFinding = mapVerdict.findings[0];
  if (mapFinding !== undefined) {
    return rejected(
      "change.schema.invalid",
      "paths",
      `the live surface-map check reports ${mapFinding.code} at ${mapFinding.field}; ${mapFindingAction(mapFinding, ref)}; path-sync --from-diff refuses whole`,
    );
  }
  if (diff === undefined) {
    if (input.facts.impact !== undefined) {
      const pin = undeclaredImpactPins(input.document, input.facts.impact)[0];
      if (pin !== undefined) {
        return rejected(
          "change.schema.invalid",
          "paths",
          `the live impact check reports change.impact.undeclared; ${impactFindingDetail(pin, ref)}`,
        );
      }
    }
    return rejected(
      "change.schema.invalid",
      "paths",
      `the changed-path diff is unreadable, so path-sync --from-diff cannot reconcile; next: ${nextLint}`,
    );
  }
  const plan = diffMovePlan(
    input.document,
    diff,
    input.folderRelative ?? "",
    input.facts.deletedPaths ?? [],
  );
  if (plan.additions.length > 0 && input.document.work.phases.length === 0) {
    return rejected(
      "change.schema.invalid",
      "work.phases",
      "the stored work declares no phase to receive an added path",
    );
  }
  const attributedAdditions: DiffAdditionAttribution[] = plan.additions.map((addition) => {
    const attribution = attributedPhaseForPath(addition.path, input.document, input.facts);
    return {
      ...addition,
      phaseId: attribution.phaseId,
      ...(attribution.failure === undefined ? {} : { failure: attribution.failure }),
    };
  });
  const missingPhase = attributedAdditions.find((item) => item.phaseId === undefined);
  if (missingPhase !== undefined) {
    return rejected(
      "change.schema.invalid",
      "work.phases",
      `no phase could be attributed for the added path ${missingPhase.path}`,
    );
  }
  const attributionDependent = plan.additions.length > 0;
  const emptiedPhase = emptiedPhaseOfNetResult(
    input.document,
    new Set(plan.removals),
    attributedAdditions,
  );
  if (emptiedPhase !== undefined) {
    return rejected(
      "change.schema.invalid",
      "paths",
      `the path-sync --from-diff removal would leave phase ${emptiedPhase} with no effective declared path; include the replacement add path in the same \`jaiship contract path-sync ${ref} --from-file --role coder\` form that removes the stale path rather than a remove-only form; a phase never empties, so path-sync --from-diff refuses whole`,
      attributionDependent,
    );
  }
  if (input.facts.impact !== undefined) {
    const pin = undeclaredImpactPins(input.document, input.facts.impact, plan)[0];
    if (pin !== undefined) {
      return rejected(
        "change.schema.invalid",
        "paths",
        `the live impact check reports change.impact.undeclared; ${impactFindingDetail(pin, ref)}`,
      );
    }
  }
  if (plan.removals.length === 0 && plan.additions.length === 0) {
    return rejected(
      "change.schema.invalid",
      "paths",
      `the diff reconciles no declared path; next: ${nextLint}`,
    );
  }
  const reason = fromDiffReasonOf(plan, attributedAdditions, input.finding);
  const payloadBytes = new TextEncoder().encode(
    JSON.stringify({
      revision: input.document.revision + 1,
      sections: ["work"],
      reason,
      throughCommand: "path-sync",
    }),
  ).length;
  if (payloadBytes > CAPSULE_MAX_EVENT_PAYLOAD_BYTES) {
    return rejected(
      "change.budget.exceeded",
      "paths",
      `the path-sync --from-diff generated event payload is ${String(payloadBytes)} bytes, over the ${String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES)}-byte capsule payload cap; split the moved paths across \`jaiship contract path-sync ${ref} --from-file --role coder\` forms of at most ${String(CONTRACT_PATH_SYNC_MAX_ENTRIES)} entries per add or remove list; path-sync --from-diff refuses whole`,
      attributionDependent,
    );
  }
  return {
    clearable: true,
    plan,
    attributedAdditions,
    reason,
  };
};

/** Apply one path-sync --from-diff reconciliation to the stored value. */
const mergeFromDiffPathSync = (input: {
  readonly storedValue: Record<string, unknown>;
  readonly current: ContractDocument;
  readonly request: ContractWriteRequest;
  readonly facts: FromDiffRuntimeFacts;
  readonly folderRelative: string;
  readonly milestone: ContractMilestoneExpectation | undefined;
}): MutationResult => {
  const { current, request, facts } = input;
  const evaluation = evaluatePathSyncFromDiff({
    changeRef: request.changeRef,
    document: current,
    folderRelative: input.folderRelative,
    facts,
    ...(request.finding === undefined ? {} : { finding: request.finding }),
  });
  if (!evaluation.clearable) return { ok: false, failures: [evaluation.failure] };
  const { plan, attributedAdditions: attributed } = evaluation;
  const value = input.storedValue;
  const work = readPath(value, ["work"]);
  if (!isRecord(work) || !Array.isArray(work.phases)) {
    return {
      ok: false,
      failures: [failure("change.schema.invalid", "work.phases", "the stored work has no phases")],
    };
  }
  const phasesRaw = work.phases;
  const removalSet = new Set(plan.removals);
  for (const phase of phasesRaw) {
    if (!isRecord(phase)) continue;
    if (Array.isArray(phase.paths)) {
      phase.paths = phase.paths.filter((entry) => !isRemovedWriteEntry(entry, removalSet));
    }
    if (Array.isArray(phase.steps)) {
      for (const step of phase.steps) {
        if (!isRecord(step) || !Array.isArray(step.paths)) continue;
        const kept = step.paths.filter((entry) => !isRemovedWriteEntry(entry, removalSet));
        if (kept.length === 0) delete step.paths;
        else step.paths = kept;
      }
    }
  }
  for (const item of attributed) {
    if (item.phaseId === undefined) {
      return {
        ok: false,
        failures: [
          failure(
            "change.schema.invalid",
            "work.phases",
            `no phase could be attributed for the added path ${item.path}`,
          ),
        ],
      };
    }
    const phase = phasesRaw.find((entry) => isRecord(entry) && line(entry.id) === item.phaseId);
    if (!isRecord(phase)) {
      return {
        ok: false,
        failures: [
          failure(
            "change.ref.unresolved",
            "work.phases",
            `the attributed phase ${item.phaseId} is not stored`,
          ),
        ],
      };
    }
    const paths = Array.isArray(phase.paths) ? [...phase.paths] : [];
    if (!paths.some((entry) => storedPathText(entry) === item.path)) {
      paths.push(item.edit === "delete" ? { path: item.path, edit: "delete" } : item.path);
    }
    phase.paths = paths;
  }
  const reason = evaluation.reason;
  value.revision = current.revision + 1;
  const parsed = parseContractValue(value, {
    ...(input.milestone === undefined ? {} : { milestone: input.milestone }),
  });
  if (!parsed.ok) return { ok: false, failures: parsed.failures };
  return {
    ok: true,
    document: parsed.document,
    mapping: { idempotencyKey: request.idempotencyKey, allocations: [], aliases: {} },
    sections: ["work"],
    event: {
      kind: "contract.written",
      payload: {
        revision: parsed.document.revision,
        sections: ["work"],
        reason,
        throughCommand: "path-sync",
      },
    },
  };
};

/** One section edit applied to the working document (GH-628 API-01). */
type SectionEditForm = {
  readonly section?: string;
  readonly list?: string;
  readonly item?: unknown;
  readonly items?: readonly unknown[];
  readonly supersedes?: string;
};

/**
 * Apply one section edit to the working document value in place.
 *
 * The same allocation, supersede, step-minting and preservation rules serve the
 * single-section add/revise path and each entry of a `sections` revise list;
 * the caller folds the entries into one revision, one event and one commit.
 */
const applySectionEdit = (input: {
  readonly value: Record<string, unknown>;
  readonly section: string;
  readonly form: SectionEditForm;
  readonly updateId?: string;
  readonly itemId?: string;
  readonly existingIds: readonly string[];
  readonly historic: readonly string[];
  readonly grammar: ChangeRegisterGrammar;
  readonly idempotencyKey: string;
}):
  | {
      readonly ok: true;
      readonly section: ContractSection;
      readonly allocations: readonly { readonly prefix: string; readonly id: string }[];
      readonly aliases: Readonly<Record<string, string>>;
    }
  | { readonly ok: false; readonly failures: readonly ContractFailure[] } => {
  const { value, grammar, idempotencyKey, historic } = input;
  const section = input.section;
  if (!(CONTRACT_SECTIONS as readonly string[]).includes(section)) {
    return {
      ok: false,
      failures: [
        failure(
          "change.schema.invalid",
          "section",
          `the section ${section} is not declared; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`,
        ),
      ],
    };
  }
  const sectionName = section as ContractSection;
  const form = input.form;
  const path = contractListPath(sectionName, form.list);
  const prefix = contractSectionPrefix(sectionName, form.list);
  if (path === undefined || prefix === undefined) {
    return {
      ok: false,
      failures: [
        failure(
          "change.schema.invalid",
          "section",
          `${sectionName} holds no allocatable list; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`,
        ),
      ],
    };
  }
  const storedList = readPath(value, path);
  const list = Array.isArray(storedList) ? [...storedList] : [];
  const existingIds = input.existingIds;
  const updateId = input.updateId ?? form.supersedes;
  const incoming = itemsOf(form);
  const creationRequestOf = (
    item: unknown,
  ): { readonly prefix: string; readonly alias?: string; readonly scope?: string } => {
    const alias = aliasOf(item);
    const scope = scopeOf(item);
    return {
      prefix,
      ...(alias === undefined ? {} : { alias }),
      ...(scope === undefined ? {} : { scope }),
    };
  };
  for (const item of incoming) {
    const alias = aliasOf(item);
    if (alias !== undefined && !ALIAS_TOKEN.test(alias)) {
      return {
        ok: false,
        failures: [failure("change.schema.invalid", "form.alias", "the alias is a token")],
      };
    }
  }
  const replacements = itemsOf(form);
  const allocationHighWater = [...existingIds];
  for (const id of historic) {
    if (!allocationHighWater.includes(id)) allocationHighWater.push(id);
  }
  const mapping = allocateIdentifiers({
    grammar,
    existing: allocationHighWater,
    creations:
      updateId === undefined
        ? incoming.filter((item) => knownId(item) === undefined).map(creationRequestOf)
        : sectionName === "decisions" && form.supersedes !== undefined
          ? replacements.slice(0, 1).map(creationRequestOf)
          : [],
    updates: [],
    idempotencyKey,
  });
  if (!mapping.ok) return { ok: false, failures: mapping.failures };
  const allocations = [...mapping.mapping.allocations];
  const aliases = { ...mapping.mapping.aliases };
  const touched = new Set<string>();

  if (updateId !== undefined) {
    if (!existingIds.includes(updateId)) {
      return {
        ok: false,
        failures: [
          failure(
            "change.ref.unresolved",
            "id",
            `the identifier ${updateId} is unknown or stale; existing identifiers: ${existingIds.join(", ")}`,
          ),
        ],
      };
    }
    const targetId = updateId;
    const index = list.findIndex((item) => knownId(item) === targetId);
    if (index < 0) {
      return {
        ok: false,
        failures: [
          failure("change.ref.unresolved", "id", `${targetId} is not stored in ${sectionName}`),
        ],
      };
    }
    touched.add(targetId);
    if (form.supersedes !== undefined && sectionName === "decisions") {
      list[index] = { ...(list[index] as Record<string, unknown>), status: "superseded" };
      const successor = itemsOf(form);
      const allocation = mapping.mapping.allocations[0];
      const nextItems = successor.map((item) =>
        withId(stripAllocationFields(item), allocation?.id ?? input.itemId ?? targetId),
      );
      for (const next of nextItems) {
        const nextId = knownId(next);
        if (nextId !== undefined) touched.add(nextId);
      }
      list.push(...nextItems);
    } else {
      const patch = itemsOf(form)[0];
      if (patch === undefined) {
        return {
          ok: false,
          failures: [failure("change.schema.invalid", "form", "the revise form carries no item")],
        };
      }
      const kept = isRecord(patch)
        ? { ...(stripAllocationFields(patch) as Record<string, unknown>), id: targetId }
        : patch;
      list[index] = kept;
    }
  } else {
    // F-9: the allocator received only the id-less items, so the creation
    // ordinal advances separately from the incoming list index.
    let creationIndex = 0;
    for (const item of incoming) {
      const id = knownId(item);
      if (id !== undefined) {
        if (!existingIds.includes(id)) {
          return {
            ok: false,
            failures: [
              failure(
                "change.ref.unresolved",
                "id",
                `the identifier ${id} is unknown or stale; existing identifiers: ${existingIds.join(", ")}`,
              ),
            ],
          };
        }
        const target = list.findIndex((storedItem) => knownId(storedItem) === id);
        if (target < 0) {
          return {
            ok: false,
            failures: [
              failure("change.ref.unresolved", "id", `${id} is not stored in ${sectionName}`),
            ],
          };
        }
        list[target] = stripAllocationFields(item);
        touched.add(id);
        continue;
      }
      const allocation = allocations[creationIndex];
      creationIndex += 1;
      if (allocation === undefined) {
        return {
          ok: false,
          failures: [failure("change.schema.invalid", "form", "an item was not allocated")],
        };
      }
      const created = withId(stripAllocationFields(item), allocation.id);
      list.push(created);
      touched.add(allocation.id);
    }
  }

  // F-15: a step is allocated `PH-<nn>-S<nn>` by the tool, never by hand.
  if (sectionName === "work") {
    const pendingSteps: PendingStep[] = [];
    const stepFailures: ContractFailure[] = [];
    const groups = storedStepGroups(list);
    mergeStepGroups(groups, historicStepGroups(historic));
    const stepFacts: StepIdentifierFacts = {
      stored: new Set(existingIds),
      historic: new Set(historic),
    };
    const formStepIds: string[] = [];
    for (const [index, phase] of list.entries()) {
      if (!isRecord(phase)) continue;
      const parent = knownId(phase);
      if (parent === undefined || !touched.has(parent)) continue;
      collectStepRequests(
        phase,
        parent,
        groups,
        `work.phases[${String(index)}]`,
        stepFailures,
        pendingSteps,
        stepFacts,
        formStepIds,
      );
    }
    if (stepFailures.length > 0) return { ok: false, failures: stepFailures };
    if (pendingSteps.length > 0) {
      const steps = allocateIdentifiers({
        grammar,
        existing: [
          ...new Set([
            ...allocationHighWater,
            ...existingIds,
            ...allocations.map((allocation) => allocation.id),
            // S-5: the form's own step identifiers are existing facts.
            ...formStepIds,
          ]),
        ],
        creations: [],
        steps: pendingSteps.map(({ parent, group }) => ({ parent, group })),
        idempotencyKey,
      });
      if (!steps.ok) return { ok: false, failures: steps.failures };
      allocations.push(...steps.mapping.allocations);
      pendingSteps.forEach((pending, index) => {
        const step = steps.mapping.allocations[index];
        if (step !== undefined) pending.step.id = step.id;
      });
    }
  }

  writePath(value, path, list);
  return { ok: true, section: sectionName, allocations, aliases };
};

/**
 * Compose the next contract value from the stored document and the request.
 *
 * Plain data in, plain data out; the delivered parser is the only validator, so
 * a write cannot carry a second schema.
 */
const mergeContractValue = (
  current: ContractDocument | undefined,
  stored: Record<string, unknown> | undefined,
  request: ContractWriteRequest,
  grammar: ChangeRegisterGrammar,
  milestone: ContractMilestoneExpectation | undefined,
  evidence: ContractClassifyEvidence | undefined,
  historic: readonly string[],
  fromDiffFacts: FromDiffRuntimeFacts,
  folderRelative: string,
): MutationResult => {
  const failures: ContractFailure[] = [];
  let value: Record<string, unknown>;
  const reason = request.reason ?? `${request.verb} write`;
  const formPhaseFailure = formPhaseIdentifierFailure(request);
  if (formPhaseFailure !== undefined) return { ok: false, failures: [formPhaseFailure] };

  if (request.verb === "set") {
    const source = mergeSource(request);
    if (!isRecord(source)) {
      return {
        ok: false,
        failures: [failure("change.schema.invalid", "form", "the set form is a mapping")],
      };
    }
    const base = current === undefined ? {} : (stored ?? {});
    // The transaction hands the absent-file base on a first write, so the stored
    // value is the creation signal (GH-496).
    const isCreation = stored === undefined;
    value = {
      ...emptyDocumentValue({
        changeRef: request.changeRef,
        generatedBy: request.generatedBy,
        title: line(source.title) ?? "the change contract",
        kind: line(source.kind) ?? "feature",
        ...(line(source.milestone) === undefined
          ? {}
          : { milestone: line(source.milestone) as string }),
      }),
      ...base,
      schemaVersion: "change.contract.v1",
      changeRef: request.changeRef,
      revision: current === undefined ? 1 : current.revision + 1,
      generatedBy: request.generatedBy,
      ...(line(source.title) === undefined ? {} : { title: source.title }),
      ...(line(source.kind) === undefined ? {} : { kind: source.kind }),
      ...(source.changeType === undefined ? {} : { changeType: source.changeType }),
      ...(source.deliveryRequest === undefined
        ? {}
        : { deliveryRequest: JSON.parse(JSON.stringify(source.deliveryRequest)) as unknown }),
      ...(source.squash === undefined
        ? {}
        : { squash: JSON.parse(JSON.stringify(source.squash)) as unknown }),
      ...(source.milestone === undefined ? {} : { milestone: source.milestone }),
    };
    // GH-496: a creation declares the change type and the delivery request; an
    // earlier contract keeps its stored header untouched by a later set.
    if (isCreation) {
      if (value.changeType === undefined) {
        failures.push(
          failure("change.schema.invalid", "changeType", "a creation set declares changeType"),
        );
      }
      if (value.deliveryRequest === undefined) {
        failures.push(
          failure(
            "change.schema.invalid",
            "deliveryRequest",
            "a creation set declares deliveryRequest",
          ),
        );
      }
      if (failures.length > 0) return { ok: false, failures };
    }
    const writtenSections = CONTRACT_AUTHOR_SECTIONS.filter(
      (section) => source[section] !== undefined,
    );
    for (const section of writtenSections) {
      value[section] = JSON.parse(JSON.stringify(source[section]));
    }
    if (source.notes !== undefined) value.notes = source.notes;
    // F-8, F-15: `set` allocates exactly as `add` does, and F-7: `flags` is
    // never written here — the section changes only through `contract classify`.
    const prepared = prepareSetSections({
      value,
      stored,
      current,
      grammar,
      idempotencyKey: request.idempotencyKey,
      sections: writtenSections,
      historic,
    });
    if ("failures" in prepared) return { ok: false, failures: prepared.failures };
    value = prepared.value;
    const parsed = parseContractValue(value, {
      ...(milestone === undefined ? {} : { milestone }),
    });
    if (!parsed.ok) return { ok: false, failures: parsed.failures };
    // S-3, T-3: the applied event names only the identifiers this revision adds
    // to the change's history, so a later `set` that drops an author-named
    // identifier never mints it again and the payload stays proportional to the
    // write.
    const storedIds = identifiersNewToHistory(
      parsed.document,
      prepared.mapping.allocations,
      historic,
    );
    return {
      ok: true,
      document: parsed.document,
      mapping: prepared.mapping,
      sections: writtenSections,
      event: {
        kind: "contract.written",
        payload: {
          revision: parsed.document.revision,
          sections: writtenSections,
          reason,
          throughCommand: "set",
          ...(isCreation ? { deliveryMetadata: "declared" } : {}),
          ...(storedIds.length === 0 ? {} : { storedIds }),
          ...(prepared.mapping.allocations.length === 0
            ? {}
            : {
                allocations: prepared.mapping.allocations.map((allocation) => ({
                  prefix: allocation.prefix,
                  id: allocation.id,
                })),
              }),
          // R-7: the alias-to-identifier mapping is part of the applied result,
          // so a replay returns exactly what the first run returned.
          ...(Object.keys(prepared.mapping.aliases).length === 0
            ? {}
            : { aliases: prepared.mapping.aliases }),
        },
      },
    };
  }

  if (current === undefined || stored === undefined) {
    return {
      ok: false,
      failures: [
        failure(
          "change.schema.invalid",
          "contract",
          `no contract is stored for ${request.changeRef}; write it with contract set first`,
        ),
      ],
    };
  }

  value = JSON.parse(JSON.stringify(stored)) as Record<string, unknown>;
  // F-28: the stored provenance names the verb that wrote this revision.
  value.generatedBy = request.generatedBy;

  if (request.verb === "path-sync") {
    if (request.fromDiff === true) {
      return mergeFromDiffPathSync({
        storedValue: value,
        current,
        request,
        facts: fromDiffFacts,
        folderRelative,
        milestone,
      });
    }
    const form = request.form ?? {};
    const phaseId = line(form.phase);
    if (phaseId === undefined) {
      return {
        ok: false,
        failures: [
          failure(
            "change.schema.invalid",
            "form.phase",
            "the path-sync form names one existing phase id",
          ),
        ],
      };
    }
    const rawAdd = form.add ?? [];
    const rawRemove = form.remove ?? [];
    if (!Array.isArray(rawAdd) || !Array.isArray(rawRemove)) {
      return {
        ok: false,
        failures: [failure("change.schema.invalid", "form", "add and remove are lists")],
      };
    }
    if (rawAdd.length === 0 && rawRemove.length === 0) {
      return {
        ok: false,
        failures: [
          failure(
            "change.schema.invalid",
            "form",
            "the path-sync form adds or removes at least one path",
          ),
        ],
      };
    }
    if (rawAdd.length > CONTRACT_PATH_SYNC_MAX_ENTRIES) {
      return {
        ok: false,
        failures: [
          failure(
            "change.schema.invalid",
            "form.add",
            `a path-sync list holds at most ${String(CONTRACT_PATH_SYNC_MAX_ENTRIES)} entries`,
          ),
        ],
      };
    }
    if (rawRemove.length > CONTRACT_PATH_SYNC_MAX_ENTRIES) {
      return {
        ok: false,
        failures: [
          failure(
            "change.schema.invalid",
            "form.remove",
            `a path-sync list holds at most ${String(CONTRACT_PATH_SYNC_MAX_ENTRIES)} entries`,
          ),
        ],
      };
    }
    const adds: { readonly entry: unknown; readonly path: string }[] = [];
    for (const [index, entry] of rawAdd.entries()) {
      const parsed = compactPathEntryPath(entry, `form.add[${String(index)}]`);
      if (!parsed.ok) return { ok: false, failures: [parsed.failure] };
      adds.push({ entry, path: parsed.path });
    }
    const removals: string[] = [];
    for (const [index, entry] of rawRemove.entries()) {
      const parsed = compactPathEntryPath(entry, `form.remove[${String(index)}]`);
      if (!parsed.ok) return { ok: false, failures: [parsed.failure] };
      removals.push(parsed.path);
    }
    const work = readPath(value, ["work"]);
    if (!isRecord(work) || !Array.isArray(work.phases)) {
      return {
        ok: false,
        failures: [
          failure("change.schema.invalid", "work.phases", "the stored work has no phases"),
        ],
      };
    }
    const phases = work.phases;
    const storedIds = phases
      .filter(isRecord)
      .map((phase) => line(phase.id))
      .filter((id): id is string => id !== undefined);
    const phase = phases.find((item) => isRecord(item) && line(item.id) === phaseId);
    if (!isRecord(phase)) {
      return {
        ok: false,
        failures: [
          failure(
            "change.ref.unresolved",
            "form.phase",
            `the phase ${phaseId} is not stored; existing phases: ${storedIds.join(", ")}`,
          ),
        ],
      };
    }
    const removeSet = new Set(removals);
    const existingPaths = Array.isArray(phase.paths) ? [...phase.paths] : [];
    const nextPaths = existingPaths.filter((entry) => {
      const path = storedPathText(entry);
      return path === undefined || !removeSet.has(path);
    });
    if (Array.isArray(phase.steps)) {
      for (const step of phase.steps) {
        if (!isRecord(step) || !Array.isArray(step.paths)) continue;
        const kept = step.paths.filter((entry) => {
          const path = storedPathText(entry);
          return path === undefined || !removeSet.has(path);
        });
        if (kept.length === 0) delete step.paths;
        else step.paths = kept;
      }
    }
    for (const add of adds) {
      const existingIndex = nextPaths.findIndex((entry) => storedPathText(entry) === add.path);
      if (existingIndex >= 0) nextPaths[existingIndex] = add.entry;
      else nextPaths.push(add.entry);
    }
    phase.paths = nextPaths;
    value.revision = current.revision + 1;
    const parsed = parseContractValue(value, {
      ...(milestone === undefined ? {} : { milestone }),
    });
    if (!parsed.ok) return { ok: false, failures: parsed.failures };
    return {
      ok: true,
      document: parsed.document,
      mapping: { idempotencyKey: request.idempotencyKey, allocations: [], aliases: {} },
      sections: ["work"],
      event: {
        kind: "contract.written",
        payload: {
          revision: parsed.document.revision,
          sections: ["work"],
          reason: request.finding === undefined ? reason : `${reason} (${request.finding})`,
          throughCommand: "path-sync",
        },
      },
    };
  }

  if (request.verb === "classify") {
    const flags = readPath(value, ["flags"]);
    if (!isRecord(flags)) {
      return {
        ok: false,
        failures: [failure("change.schema.invalid", "flags", "the flags section is absent")],
      };
    }
    const active = Array.isArray(flags.active) ? [...flags.active] : [];
    const removed = Array.isArray(flags.removed) ? [...flags.removed] : [];
    const applied: string[] = [];
    for (const flag of request.confirm ?? []) {
      if (!(CONTRACT_FLAGS as readonly string[]).includes(flag)) {
        failures.push(
          failure("change.schema.invalid", "flags.active", `${flag} is not a declared flag`),
        );
        continue;
      }
      if ((CONTRACT_OWNER_FLAGS as readonly string[]).includes(flag) && request.role !== "owner") {
        failures.push(
          failure(
            "change.role.forbidden",
            "flags.active",
            `${flag} is confirmed only by the owner's answer to a gate`,
          ),
        );
        continue;
      }
      if (!active.includes(flag)) active.push(flag);
      applied.push(flag);
    }
    for (const flag of request.remove ?? []) {
      if (!(CONTRACT_FLAGS as readonly string[]).includes(flag)) {
        failures.push(
          failure("change.schema.invalid", "flags.active", `${flag} is not a declared flag`),
        );
        continue;
      }
      if (!active.includes(flag)) {
        failures.push(
          failure("change.ref.unresolved", "flags", `${flag} is not active; nothing to remove`),
        );
        continue;
      }
      if ((CONTRACT_PM_REMOVABLE_FLAGS as readonly string[]).includes(flag)) {
        const fact =
          request.reason === undefined ? undefined : /VFACT-[0-9]{2,}/u.exec(request.reason)?.[0];
        if (fact === undefined) {
          failures.push(
            failure(
              "change.role.forbidden",
              "flags.active",
              `${flag} is removed by the PM only with a VFACT-`,
            ),
          );
          continue;
        }
        if (evidence !== undefined && !evidence.hasVfact(request.changeRef, fact)) {
          failures.push(
            failure(
              "change.ref.unresolved",
              "flags.active",
              `${fact} does not resolve to a stored verified fact`,
            ),
          );
          continue;
        }
      } else if ((CONTRACT_OWNER_FLAGS as readonly string[]).includes(flag)) {
        if (evidence?.hasOwnerAnswer(request.changeRef, flag) !== true) {
          failures.push(
            failure(
              "change.role.forbidden",
              "flags.active",
              `${flag} is removed only after the owner's answer to a gate`,
            ),
          );
          continue;
        }
      }
      active.splice(active.indexOf(flag), 1);
      removed.push({ flag, reason: request.reason ?? reason });
      applied.push(flag);
    }
    if (failures.length > 0) return { ok: false, failures };
    flags.active = active;
    flags.removed = removed;
    const parsed = parseContractValue(value, {
      ...(milestone === undefined ? {} : { milestone }),
    });
    if (!parsed.ok) return { ok: false, failures: parsed.failures };
    return {
      ok: true,
      document: parsed.document,
      mapping: { idempotencyKey: request.idempotencyKey, allocations: [], aliases: {} },
      sections: ["flags"],
      event: {
        kind: "change.classified",
        payload: {
          flag: applied[0] ?? "",
          flags: applied,
          revision: parsed.document.revision,
          reason: `confirmed ${(request.confirm ?? []).join(",") || "none"}; removed ${(request.remove ?? []).join(",") || "none"}; kind ${parsed.document.kind}; shape ${parsed.document.work.phases.length} phases`,
          ...(request.reason === undefined ? {} : { reference: request.reason }),
          changeRef: request.changeRef,
        },
      },
    };
  }

  // add / revise
  const form = request.form ?? {};
  type EntryPlan = {
    readonly section: string | undefined;
    readonly form: SectionEditForm;
    readonly updateId: string | undefined;
    readonly itemId: string | undefined;
    readonly field: string;
  };
  if (request.verb === "revise" && form.sections !== undefined && form.sections.length === 0) {
    return {
      ok: false,
      failures: [
        failure(
          "change.schema.invalid",
          "form.sections",
          "the sections list must carry at least one section edit",
        ),
      ],
    };
  }
  const edits: readonly EntryPlan[] =
    request.verb === "revise" && form.sections !== undefined
      ? form.sections.map((entry, index) => ({
          section: entry.section,
          form: {
            ...(entry.list === undefined ? {} : { list: entry.list }),
            ...(entry.item === undefined ? {} : { item: entry.item }),
            ...(entry.items === undefined ? {} : { items: entry.items }),
            ...(entry.supersedes === undefined ? {} : { supersedes: entry.supersedes }),
          },
          updateId: entry.supersedes,
          itemId: undefined,
          field: `form.sections[${String(index)}].section`,
        }))
      : [
          {
            section: request.section,
            form: {
              ...(form.list === undefined ? {} : { list: form.list }),
              ...(form.item === undefined ? {} : { item: form.item }),
              ...(form.items === undefined ? {} : { items: form.items }),
              ...(form.supersedes === undefined ? {} : { supersedes: form.supersedes }),
            },
            updateId: request.itemId ?? form.supersedes,
            itemId: request.itemId,
            field: "section",
          },
        ];
  const writtenSections: string[] = [];
  const allocations: { readonly prefix: string; readonly id: string }[] = [];
  const aliases: Record<string, string> = {};
  let existingIds = collectContractIdentifiers(current);
  for (const edit of edits) {
    if (
      edit.section === undefined ||
      !(CONTRACT_SECTIONS as readonly string[]).includes(edit.section)
    ) {
      const detail =
        edit.section === undefined
          ? `${request.verb === "revise" ? "the revise form" : "the write"} names no declared section; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`
          : `the section ${edit.section} is not declared; accepted section keys: ${ACCEPTED_SECTION_KEYS_TEXT}`;
      return { ok: false, failures: [failure("change.schema.invalid", edit.field, detail)] };
    }
    const sectionName = edit.section as ContractSection;
    if (!writtenSections.includes(sectionName)) writtenSections.push(sectionName);
    const applied = applySectionEdit({
      value,
      section: sectionName,
      form: edit.form,
      ...(edit.updateId === undefined ? {} : { updateId: edit.updateId }),
      ...(edit.itemId === undefined ? {} : { itemId: edit.itemId }),
      existingIds,
      historic,
      grammar,
      idempotencyKey: request.idempotencyKey,
    });
    if (!applied.ok) return applied;
    for (const [alias, id] of Object.entries(applied.aliases)) {
      if (Object.hasOwn(aliases, alias)) {
        return {
          ok: false,
          failures: [
            failure(
              "change.schema.invalid",
              "form.alias",
              `the alias ${alias} is declared twice in one write`,
            ),
          ],
        };
      }
      aliases[alias] = id;
    }
    allocations.push(...applied.allocations);
    for (const allocation of applied.allocations) {
      if (!existingIds.includes(allocation.id)) existingIds = [...existingIds, allocation.id];
    }
  }

  value.revision = current.revision + 1;
  const substituted = substituteAliases(value, aliases) as Record<string, unknown>;
  const parsed = parseContractValue(substituted, {
    ...(milestone === undefined ? {} : { milestone }),
  });
  if (!parsed.ok) return { ok: false, failures: parsed.failures };
  // S-3, T-3: the applied event names only the identifiers this revision adds
  // to the change's history.
  const storedIds = identifiersNewToHistory(parsed.document, allocations, historic);
  return {
    ok: true,
    document: parsed.document,
    mapping: { idempotencyKey: request.idempotencyKey, allocations, aliases },
    sections: writtenSections,
    event: {
      kind: "contract.written",
      payload: {
        revision: parsed.document.revision,
        sections: writtenSections,
        reason: request.finding === undefined ? reason : `${reason} (${request.finding})`,
        throughCommand: request.verb,
        ...(storedIds.length === 0 ? {} : { storedIds }),
        ...(allocations.length === 0
          ? {}
          : {
              allocations: allocations.map((allocation) => ({
                prefix: allocation.prefix,
                id: allocation.id,
              })),
            }),
        // R-7: the applied event records the alias mapping beside the allocations.
        ...(Object.keys(aliases).length === 0 ? {} : { aliases }),
      },
    },
  };
};

/** The flags a classification leaves behind, as the identity of its event (N-4). */
const classifyStateKey = (document: ContractDocument): string =>
  canonicalCapsuleJson({
    active: [...document.flags.active].sort(),
    removed: document.flags.removed.map((entry) => entry.flag).sort(),
  });

/** Whether a classification request changes the stored flags at all (N-4). */
const classificationChanges = (
  document: ContractDocument,
  request: ContractWriteRequest,
): boolean => {
  const active = new Set<string>(document.flags.active);
  if ((request.confirm ?? []).some((flag) => !active.has(flag))) return true;
  return (request.remove ?? []).some((flag) => active.has(flag));
};

/**
 * The allocations an applied `contract.written` event carries (F-10): the
 * payload is the replay's record, so a replayed phase, step or alias-carrying
 * item returns the identifiers the first write minted even after compaction.
 */
const allocationsOfEventPayload = (
  payload: Readonly<Record<string, unknown>> | undefined,
): readonly { readonly prefix: string; readonly id: string }[] | undefined => {
  if (payload === undefined) return undefined;
  const value = payload.allocations;
  if (!Array.isArray(value)) return undefined;
  const allocations: { prefix: string; id: string }[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const { prefix, id } = entry;
    if (typeof prefix === "string" && typeof id === "string") allocations.push({ prefix, id });
  }
  return allocations;
};

/**
 * The alias mapping an applied `contract.written` event carries (R-7): a replay
 * returns the mapping its first run returned, never an empty one.
 */
const aliasesOfEventPayload = (
  payload: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, string>> => {
  if (payload === undefined) return {};
  const value = payload.aliases;
  if (!isRecord(value)) return {};
  const aliases: Record<string, string> = {};
  for (const [alias, id] of Object.entries(value)) {
    if (typeof id === "string") aliases[alias] = id;
  }
  return aliases;
};

/**
 * The identifiers an applied event records as new to the change's history
 * (S-3, T-3): the revision's stored identifiers minus the ones the event's own
 * allocations already carry and the ones an earlier applied event already
 * named. The reader unions every event, so the history still covers every
 * stored identifier while the payload stays proportional to the write.
 */
const identifiersNewToHistory = (
  document: ContractDocument,
  allocations: readonly { readonly id: string }[],
  historic: readonly string[],
): readonly string[] => {
  const known = new Set<string>(historic);
  for (const allocation of allocations) known.add(allocation.id);
  return collectContractIdentifiers(document).filter((id) => !known.has(id));
};

/** Every identifier an applied payload records as new to the history (S-3). */
const storedIdsOfEventPayload = (
  payload: Readonly<Record<string, unknown>> | undefined,
): readonly string[] => {
  if (payload === undefined) return [];
  const value = payload.storedIds;
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
};

/**
 * Every identifier the change has ever stored, read from the applied
 * `contract.written` payloads (N-8, S-3).
 *
 * Allocation is above every identifier the document has ever stored, not only
 * the ones it stores now: a `set` that drops an identifier must never re-mint it
 * for other content. The payloads carry each write's allocations and, since
 * S-3, the identifiers each write added to the history, so an identifier the
 * author named is in the history too. The capsule is the history and no second
 * store is introduced.
 */
const historicAllocationIds = (
  capsule: ContractWriteRuntime["capsule"],
  folder: string,
): readonly string[] => {
  const ids: string[] = [];
  const seen = new Set<string>();
  const push = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  for (const key of capsule.eventKeys(folder)) {
    const payload = capsule.eventPayload(folder, key);
    if (payload === undefined) continue;
    for (const allocation of allocationsOfEventPayload(payload) ?? []) push(allocation.id);
    for (const id of storedIdsOfEventPayload(payload)) push(id);
  }
  return ids;
};

/**
 * Recover the allocation a replayed write recorded.
 *
 * The contract schema declares no receipt and the event payload is closed, so
 * the stored items are the record: an item whose every field but `id` equals the
 * form item carries the identifier the first write minted.
 */
const recoverAllocations = (
  document: ContractDocument,
  request: ContractWriteRequest,
): readonly { readonly prefix: string; readonly id: string }[] => {
  // N-8, R-1, Q-10: this recovery is the FALLBACK, and it answers [] for these
  // verbs. A `set` re-mints never and a `classify` mints never, so their replay
  // legitimately returns no allocation. A `revise` may mint a step or a
  // supersede successor, and its replay returns that allocation only because the
  // applied event's payload carries it; on a capsule with no payload reader the
  // fallback would answer [] for a minting revise. The comment states what holds.
  if (
    request.verb === "set" ||
    request.verb === "classify" ||
    request.verb === "revise" ||
    request.verb === "path-sync"
  ) {
    return [];
  }
  const section = request.section;
  if (section === undefined || !(CONTRACT_SECTIONS as readonly string[]).includes(section)) {
    return [];
  }
  const form = request.form ?? {};
  const path = contractListPath(section as ContractSection, form.list);
  const prefix = contractSectionPrefix(section as ContractSection, form.list);
  if (path === undefined || prefix === undefined) return [];
  const stored = readPath(JSON.parse(JSON.stringify(document)), path);
  const list = Array.isArray(stored) ? stored : [];
  const strip = (value: unknown): string => {
    if (!isRecord(value)) return canonicalCapsuleJson(value);
    const { id: _id, ...rest } = value;
    // F-10: the comparison is canonical, so a form whose key order differs from
    // the stored emission recovers the same allocation.
    return canonicalCapsuleJson(rest);
  };
  const allocations: { prefix: string; id: string }[] = [];
  for (const item of itemsOf(form)) {
    if (knownId(item) !== undefined) continue;
    const wanted = strip(item);
    for (const entry of list) {
      if (strip(entry) !== wanted) continue;
      const id = knownId(entry);
      if (id !== undefined && !allocations.some((entryId) => entryId.id === id)) {
        allocations.push({ prefix, id });
        break;
      }
    }
  }
  return allocations;
};

/** The write-side legacy check delegates to the shared compatibility detector. */
const isLegacyFolder = (files: readonly string[], changeRef: string): boolean =>
  isLegacyChangeFolder(files, changeRef);

/** The secret-scan walk over every persisted string, naming the field only. */
const scanDocument = (
  value: unknown,
  scan: (text: string) => boolean,
  path: string,
): ContractFailure | undefined => {
  if (typeof value === "string") {
    return scan(value)
      ? failure("change.secret.detected", path, "a persisted string carries a secret")
      : undefined;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const found = scanDocument(item, scan, `${path}[${String(index)}]`);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (isRecord(value)) {
    for (const key of Object.keys(value)) {
      const found = scanDocument(value[key], scan, path === "" ? key : `${path}.${key}`);
      if (found !== undefined) return found;
    }
  }
  return undefined;
};

/**
 * Run one contract write through the delivered transaction.
 *
 * Total: every path returns an outcome, the lock is always released, and a
 * refusal leaves zero bytes and no event.
 */
export const runContractWrite = async (
  runtime: ContractWriteRuntime,
  request: ContractWriteRequest,
): Promise<ContractWriteOutcome> => {
  const nextCommand = contractNextCommand({ verb: request.verb, changeRef: request.changeRef });
  if (!(CHANGE_WRITER_ROLES as readonly string[]).includes(request.role)) {
    return refusal(
      "change.schema.invalid",
      `the role ${request.role} is not declared`,
      nextCommand,
      { field: "role" },
    );
  }
  const sections = contractSectionsOf(request);
  if (sections.length === 0) {
    return refusal(
      "change.schema.invalid",
      `the section ${request.section ?? "<none>"} is not declared`,
      nextCommand,
      { field: "section" },
    );
  }
  for (const section of sections) {
    const allowed =
      request.verb === "path-sync" ? CONTRACT_PATH_SYNC_ROLES : CONTRACT_SECTION_ROLES[section];
    if (!(allowed as readonly string[]).includes(request.role)) {
      const finding =
        section === "proofs"
          ? mechanicalFinding({ check: "contract.role", subject: request.changeRef, section })
          : undefined;
      return refusal(
        "change.role.forbidden",
        request.verb === "path-sync"
          ? `the role ${request.role} has no rights over path-sync; use contract-author or coder`
          : `the role ${request.role} has no rights over ${section}`,
        nextCommand,
        { field: section, ...(finding === undefined ? {} : { finding }) },
      );
    }
  }

  const located: ChangeStoreLocation = runtime.store.resolve(request.changeRef);
  if (!located.ok) return refusal(located.code, located.detail, nextCommand);
  if (isLegacyFolder(runtime.store.listFolder(located.folder), request.changeRef)) {
    return refusal(
      "change.file.legacy",
      "the change folder is on the earlier shape; a file a change in flight carries is never written",
      nextCommand,
    );
  }

  const folderRelative = changeFolderRelative(located.folder);
  let fromDiffFacts: FromDiffRuntimeFacts = {
    diff: runtime.diff,
    deletedPaths: runtime.deletedPaths,
    surfaceMap: runtime.surfaceMap,
    signedFlags: runtime.signedFlags,
    events: runtime.events,
    headSha: runtime.headSha,
    pathCommitMessages: runtime.pathCommitMessages,
    pathCommitFailures: undefined,
    impact: runtime.impact,
  };
  if (
    request.verb === "path-sync" &&
    request.fromDiff === true &&
    runtime.readPathCommitMessages !== undefined &&
    runtime.diff !== undefined
  ) {
    const storedText = runtime.store.read(located.file);
    const decoded = storedText === undefined ? undefined : runtime.yaml.parse(storedText);
    const parsedDocument = decoded?.ok ? parseContractValue(decoded.value) : undefined;
    if (parsedDocument?.ok) {
      const plan = diffMovePlan(
        parsedDocument.document,
        runtime.diff,
        folderRelative,
        runtime.deletedPaths ?? [],
      );
      const evaluated = evaluatePathSyncFromDiff({
        changeRef: request.changeRef,
        document: parsedDocument.document,
        folderRelative,
        facts: fromDiffFacts,
        ...(request.finding === undefined ? {} : { finding: request.finding }),
      });
      const attributionMatters =
        plan.additions.length > 0 && (evaluated.clearable || evaluated.attributionDependent);
      if (attributionMatters) {
        const messages = new Map<string, readonly string[]>();
        const failures = new Map<string, string>();
        for (const addition of plan.additions) {
          try {
            const read = await runtime.readPathCommitMessages(addition.path);
            if (read.messages !== undefined) messages.set(addition.path, read.messages);
            else
              failures.set(
                addition.path,
                read.failure ?? "the per-path commit read returned no result",
              );
          } catch {
            failures.set(addition.path, "the per-path commit read failed");
          }
        }
        fromDiffFacts = {
          ...fromDiffFacts,
          pathCommitMessages: (path) => messages.get(path) ?? runtime.pathCommitMessages?.(path),
          pathCommitFailures: (path) => failures.get(path),
        };
      }
    }
  }
  const effectiveIdempotencyKey = (() => {
    if (request.verb !== "path-sync" || request.fromDiff !== true) return request.idempotencyKey;
    // The key is derived from the ref, the mode, the current head SHA and the
    // sorted diff paths, so an identical same-head retry replays the recorded
    // revision while a retry after HEAD moved derives a different key and is
    // refused stale by the trigger.
    const diffPaths = [...new Set(runtime.diff ?? [])].sort((left, right) =>
      left.localeCompare(right, "en"),
    );
    return deriveChangeIdempotencyKey([
      "contract",
      "path-sync",
      "from-diff",
      request.changeRef,
      runtime.headSha ?? "",
      ...diffPaths,
    ]);
  })();
  const eventKey = deriveCapsuleEventKey([
    request.changeRef,
    request.verb,
    effectiveIdempotencyKey,
  ]);
  let mutation: MutationResult | undefined;
  let recordedSectionList: readonly string[] = sections;
  // F-16: the verdict the report carries is the one this write computed.
  let computedVerdict: "clean" | undefined;
  // The event payload is the mutation's, evaluated under the lock: the one
  // declared payload key set, with this write's revision and section list.
  const stateEvent: {
    kind: CapsuleEventKind;
    eventKey: string;
    payload: Readonly<Record<string, unknown>>;
  } = {
    kind: request.verb === "classify" ? "change.classified" : "contract.written",
    eventKey,
    payload: {
      revision: 0,
      sections,
      reason: request.reason ?? `${request.verb} write`,
      throughCommand: request.verb,
    },
  };

  const hooks: ChangeWriteHooks<ContractDocument> = {
    decode: (text) => {
      const parsed = runtime.yaml.parse(text);
      return parsed.ok ? parsed.value : undefined;
    },
    parse: (value) => {
      // N-7: the STORED document parses under its own declared milestone; the
      // live tracker expectation is applied to the NEXT document only, so a
      // ticket that moves does not refuse the write that carries the new value.
      const parsed = parseContractValue(value);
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
    base: () => ({
      schemaVersion: CONTRACT_SCHEMA_ID,
      changeRef: request.changeRef,
      revision: 0,
      generatedBy: request.generatedBy,
      title: "the change contract",
      kind: "feature",
      goal: {
        statement: "the change contract",
        docs: "none",
        scope: { in: [], interfaces: [] },
        nonGoals: [],
      },
      criteria: [],
      facts: [],
      decisions: { taken: [], openQuestions: [] },
      proofs: { obligations: [], tests: [] },
      work: { phases: [] },
      flags: { active: [], removed: [], risks: [] },
    }),
    canonicalBytes: emitContractDocument,
    validate: (document) => {
      // U-1: the whole-file validation parses the exact bytes this write is
      // about to land through the same contract port every reader uses, so a
      // document no reader can parse is refused `change.schema.invalid`
      // (consequence `not_landed`) before the transaction commits. Over-cap
      // bytes are the byte cap's own `change.budget.exceeded` refusal below, so
      // they are never masked by a parse issue here.
      const bytes = emitContractDocument(document);
      if (new TextEncoder().encode(bytes).length > CONTRACT_MAX_BYTES) return [];
      const reparsed = runtime.yaml.parse(bytes);
      return reparsed.ok
        ? []
        : [
            {
              code: "change.schema.invalid",
              field: "<document>",
              detail:
                "the canonical contract does not parse as YAML 1.2 through the reader port; nothing is written",
            } satisfies ChangeIssue,
          ];
    },
    refusalFor: (document) => {
      if (mutation !== undefined && !mutation.ok) {
        const first = mutation.failures[0];
        return {
          ok: false,
          code: first?.code ?? "change.schema.invalid",
          detail: first?.detail ?? "the write is refused",
          ...(first?.field === undefined ? {} : { field: first.field }),
        } satisfies ChangeTransactionRefusal;
      }
      const bytes = emitContractDocument(document);
      const cap = checkContractBytes(bytes);
      if (cap !== undefined) {
        return {
          ok: false,
          code: cap.code,
          detail: `the canonical contract is ${String(new TextEncoder().encode(bytes).length)} bytes; the cap is ${String(CONTRACT_MAX_BYTES)} (nothing is truncated)`,
          field: cap.field,
        } satisfies ChangeTransactionRefusal;
      }
      if (runtime.secretScan !== undefined) {
        const found = scanDocument(document, runtime.secretScan, "");
        if (found !== undefined) {
          return {
            ok: false,
            code: found.code,
            detail: found.detail,
            field: found.field,
          } satisfies ChangeTransactionRefusal;
        }
      }
      if (runtime.commandPolicy !== undefined) {
        const refused = refusedCitedCommand(document, runtime.commandPolicy);
        if (refused !== undefined) {
          return {
            ok: false,
            code: COMMAND_POLICY_DENIAL_CODE,
            detail: `${refused.detail} (cited at ${refused.field})`,
            field: refused.field,
          } satisfies ChangeTransactionRefusal;
        }
      }
      const dangling = resolveContractReferences(document)[0];
      if (dangling !== undefined) {
        return {
          ok: false,
          code: dangling.code,
          detail: dangling.detail,
          field: dangling.field,
        } satisfies ChangeTransactionRefusal;
      }
      if (request.verb !== "classify") {
        const invariant = writeInvariantViolation(document, request, runtime.pathIsDirectory);
        if (invariant !== undefined) {
          return {
            ok: false,
            code: invariant.code,
            detail: invariant.detail,
            field: invariant.field,
          } satisfies ChangeTransactionRefusal;
        }
      }
      if ((request.verb === "set" || request.verb === "revise") && runtime.impact !== undefined) {
        const pin = undeclaredImpactPins(document, runtime.impact)[0];
        if (pin !== undefined) {
          return {
            ok: false,
            code: "change.impact.undeclared",
            field: pin.path,
            detail: impactPinSentence(pin),
          } satisfies ChangeTransactionRefusal;
        }
      }
      computedVerdict = "clean";
      return undefined;
    },
    isReplay: (document, idempotencyKey) => {
      if (request.verb === "classify") {
        // N-4: a classification that changes nothing answers as a replay and
        // never reaches the commit primitive; a re-confirm leaves a different
        // flag state, so its event key differs and the change is recorded.
        // R-2: a change with no stored contract is not a replay — the receipt
        // arm would name a receipt that does not exist. The mutation answers the
        // stored-document refusal instead.
        if (document === undefined) return false;
        // A non-owner confirm of an owner-only flag is refused even when the
        // flag is already active, so it must reach the mutation's role check
        // instead of answering as a no-change replay.
        if (
          request.role !== "owner" &&
          (request.confirm ?? []).some((flag) =>
            (CONTRACT_OWNER_FLAGS as readonly string[]).includes(flag),
          )
        ) {
          return false;
        }
        if (!classificationChanges(document, request)) return true;
        const key = deriveCapsuleEventKey([
          request.changeRef,
          request.verb,
          idempotencyKey,
          classifyStateKey(document),
        ]);
        return runtime.capsule.lastAppliedEventKey(located.folder, "change.classified") === key;
      }
      const key = deriveCapsuleEventKey([
        request.changeRef,
        request.verb,
        request.fromDiff === true ? effectiveIdempotencyKey : idempotencyKey,
      ]);
      // N-3: any applied key is a receipt for `set`, `add` and `revise`, so a
      // retried write after a later one replays instead of allocating afresh.
      return runtime.capsule.eventKeys(located.folder).includes(key);
    },
    revisionOf: (document) => document.revision,
    withRevision: (document, revision) => ({ ...document, revision }),
    changeRefOf: (document) => document.changeRef,
  };

  const storedTextForMessage = runtime.store.read(located.file);
  const storedForMessage = (() => {
    if (storedTextForMessage === undefined) return undefined;
    const decoded = runtime.yaml.parse(storedTextForMessage);
    if (!decoded.ok) return undefined;
    const parsed = parseContractValue(decoded.value);
    return parsed.ok ? parsed.document : undefined;
  })();
  const setSource = request.verb === "set" ? mergeSource(request) : undefined;
  const sourceForMessage = isRecord(setSource) ? setSource : undefined;
  const messageRevisions = storedForMessage === undefined ? 1 : storedForMessage.revision + 1;
  const candidateChangeType =
    storedForMessage?.changeType ??
    (sourceForMessage === undefined ? undefined : line(sourceForMessage.changeType));
  const messageChangeType = (COMMIT_TYPES as readonly string[]).includes(candidateChangeType ?? "")
    ? (candidateChangeType as (typeof COMMIT_TYPES)[number])
    : request.verb === "classify"
      ? "chore"
      : "docs";
  const messageTitle =
    storedForMessage?.title ??
    (sourceForMessage === undefined ? undefined : line(sourceForMessage.title)) ??
    request.changeRef;
  const messageSections = [
    ...(request.section === undefined ? [] : [request.section]),
    ...(request.confirm ?? []),
    ...(request.remove ?? []),
  ];
  const storedIds = request.itemId === undefined ? [] : [request.itemId];
  const messageContext = buildMessageContext({
    change: {
      ref: request.changeRef,
      title: messageTitle,
      changeType: messageChangeType,
      revision: messageRevisions,
    },
    operation: {
      kind: request.verb === "classify" ? "contract.classified" : "contract.written",
      actor: request.role,
      domain: "contract",
      command: `contract ${request.verb} ${request.changeRef}`,
      at: runtime.nowIso?.() ?? "",
    },
    payload:
      request.verb === "classify"
        ? contractClassifiedPayload({
            flagsActive: request.confirm ?? [],
            flagsProposed: [],
            roles: [request.role],
          })
        : contractWrittenPayload({
            verb: request.verb,
            sections: messageSections,
            storedIds,
            allocations: [],
            ...(request.reason === undefined ? {} : { reason: request.reason }),
            revision: messageRevisions,
          }),
    references: { changeRef: request.changeRef },
    meta: runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
  });
  const rendered = composeMessage({ context: messageContext });
  if (!rendered.ok) {
    return refusal(rendered.code, rendered.summary, nextCommand);
  }

  const outcome = await runTypedChangeWrite(
    {
      clock: { nowIso: runtime.nowIso ?? (() => "") },
      store: runtime.store,
      repository: runtime.repository,
      decode: hooks.decode,
      lockPath: runtime.lockPath(request.changeRef),
      lock: runtime.lock,
      generationFacts: runtime.generationFacts,
      validate: () => [],
      capsule: runtime.capsule,
    },
    {
      changeRef: request.changeRef,
      role: request.role,
      idempotencyKey: effectiveIdempotencyKey,
      generatedBy: request.generatedBy,
      mutate: (current) => {
        const storedText = runtime.store.read(located.file);
        const decoded = storedText === undefined ? undefined : hooks.decode(storedText);
        // N-8: the high-water mark is the change's whole `contract.written`
        // history, read under the lock so a concurrent write cannot slip an
        // identifier in after the read.
        const historic = historicAllocationIds(runtime.capsule, located.folder);
        mutation = mergeContractValue(
          current,
          isRecord(decoded) ? decoded : undefined,
          request,
          runtime.grammar,
          runtime.milestone,
          runtime.evidence,
          historic,
          fromDiffFacts,
          folderRelative,
        );
        if (!mutation.ok) return current;
        // F-18: the stored bytes are the compact form, so compact rules 2 and
        // 3 are a stored-form rule rather than a discarded intermediate.
        const compacted = compactContract(mutation.document, {
          gateNames: runtime.gateNames ?? [],
        });
        if (!compacted.ok) {
          mutation = { ok: false, failures: compacted.failures };
          return current;
        }
        recordedSectionList = mutation.sections;
        stateEvent.kind = mutation.event.kind;
        stateEvent.payload = mutation.event.payload;
        if (request.verb === "classify") {
          // N-4: the event key carries the state the classification leaves, so
          // a re-confirm is a recorded event and a no-change retry replays.
          stateEvent.eventKey = deriveCapsuleEventKey([
            request.changeRef,
            request.verb,
            effectiveIdempotencyKey,
            classifyStateKey(compacted.document),
          ]);
        }
        return compacted.document;
      },
      message: { subject: rendered.subject, body: renderedCommitBody(rendered) },
      stateEvent,
      ...(request.expectedRevision === undefined
        ? {}
        : { expectedRevision: request.expectedRevision }),
      ...(request.expectedGeneration === undefined
        ? {}
        : { expectedGeneration: request.expectedGeneration }),
    },
    hooks,
  );

  if (!outcome.ok) {
    return refusal(outcome.code, outcome.detail, nextCommand, {
      ...(outcome.field === undefined ? {} : { field: outcome.field }),
      ...(outcome.observedRevision === undefined
        ? {}
        : { observedRevision: outcome.observedRevision }),
      ...(outcome.observedGeneration === undefined
        ? {}
        : { observedGeneration: outcome.observedGeneration }),
    });
  }

  return {
    ok: true,
    document: outcome.document,
    report: {
      ...outcome.report,
      lintVerdict: computedVerdict ?? "clean",
      role: request.role,
      sections: recordedSectionList,
      nextCommand,
      allocations:
        mutation?.ok === true
          ? mutation.mapping.allocations.map((allocation) => ({
              prefix: allocation.prefix,
              id: allocation.id,
            }))
          : outcome.report.replayed
            ? (allocationsOfEventPayload(runtime.capsule.eventPayload(located.folder, eventKey)) ??
              recoverAllocations(outcome.document, request))
            : [],
      aliases:
        mutation?.ok === true
          ? mutation.mapping.aliases
          : outcome.report.replayed
            ? aliasesOfEventPayload(runtime.capsule.eventPayload(located.folder, eventKey))
            : {},
    },
  };
};

/** Every persisted string a scan reads, with its field (the delivered vocabulary). */
export const contractScanStrings = (document: ContractDocument): readonly ChangeScannedString[] => {
  const strings: ChangeScannedString[] = [];
  const walk = (value: unknown, path: string): void => {
    if (typeof value === "string") {
      strings.push({ field: path, value });
      return;
    }
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) walk(item, `${path}[${String(index)}]`);
      return;
    }
    if (isRecord(value)) {
      for (const key of Object.keys(value)) walk(value[key], path === "" ? key : `${path}.${key}`);
    }
  };
  walk(document, "");
  return strings;
};
