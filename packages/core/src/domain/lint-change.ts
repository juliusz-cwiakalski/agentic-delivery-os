/**
 * The `lint change` domain (GH-435 F-4; DM-2, DM-3; AC-F4-1..AC-F4-6).
 *
 * Nine steps in the declared order, stopping at the first failure. Every failure
 * code is a row of the error table; every warning is reported and never changes
 * the verdict. Pure by construction: the file bytes, the YAML port, the register
 * grammar, the allowlist, the diff, the path facts, the secret scan, the mirror
 * table and the writing-commit facts arrive as injected values, so this module
 * reads no filesystem, no configuration, no clock and no process.
 *
 * Step five consumes `decideCommandPolicy`; the lint never runs a cited command,
 * because executing one is the preflight's job and the policy runner's.
 */
import {
  type ChangeRegisterGrammar,
  CONTRACT_LINT_STEP_IDS,
  CONTRACT_MAX_NOTES,
  CONTRACT_REQUIRED_DELIVERY_KEYS,
  type ContractCommandSlot,
  type ContractCommandSpec,
  type ContractDocument,
  type ContractLintStep,
  type ContractMilestoneExpectation,
  type ContractPath,
} from "#contracts";
import {
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  acceptanceTestPathViolation,
} from "./acceptance-guard.js";
import { identifierViolations } from "./change-open-items.js";
import { decideCommandPolicy } from "./command-policy.js";
import { checkStepPaths, compactContract, effectiveStepPaths } from "./contract-compact-form.js";
import { changeFolderRecoveryGuidance } from "./contract-compatibility.js";
import {
  type ContractYamlPort,
  checkContractBytes,
  emitContractDocument,
  parseContractValue,
  phaseTitleViolation,
} from "./contract-document.js";
import { parseStepIdentifier } from "./contract-identifiers.js";
import { contractScanStrings, mechanicalFinding } from "./contract-write.js";
import {
  evaluateImpactPins,
  type ImpactFacts,
  impactBoundsDetail,
  impactInputOf,
  impactPinDetail,
} from "./impact-scan.js";
import { parseLandingHeader } from "./merge-landing-subject.js";
import { obligationGuardIssues } from "./obligation-status.js";
import { globToRegExp } from "./plan-paths.js";
import {
  checkSurfaceMap,
  type SurfaceMapRead,
  type SurfaceMapReport,
  surfaceMapReport,
} from "./surface-map.js";

// phaseTitleViolation: the shared verb-phrase rule from contract-document.ts.

/** The one gate-set identity a `lint change` run records (EVT-GATE-OUTCOME). */
export const LINT_CHANGE_GATE_SET = "change.lint.v1" as const;

/** Every failure code the lint may raise: the closed table, step by step (Appendix C). */
export const LINT_CHANGE_FAILURE_CODES = [
  "change.schema.invalid",
  "change.budget.exceeded",
  "change.id.duplicate",
  "change.ref.unresolved",
  "change.coverage.missing",
  "change.obligation.unpinned",
  "change.phase.title.invalid",
  "change.paths.out-of-scope",
  "change.paths.unmodified",
  "change.map.protected",
  "change.map.narrowed",
  "change.command.not-allowed",
  "change.secret.detected",
  "change.canonical.diverges",
  "change.provenance.missing",
  "change.impact.undeclared",
] as const;

/** One failure code the lint may raise. */
export type LintChangeCode = (typeof LINT_CHANGE_FAILURE_CODES)[number];

/** The warning kinds: an undeclared path, a missing CI mirror, an escalation, a measure. */
export const LINT_CHANGE_WARNING_KINDS = [
  "change.paths.undeclared",
  "change.paths.not-started",
  "change.paths.capped",
  "ci-mirror-missing",
  "flag-escalation",
  "measure",
  "change.phase.subject.weak",
  "change.impact.bounded",
] as const;

/** One warning kind. */
export type LintChangeWarningKind = (typeof LINT_CHANGE_WARNING_KINDS)[number];

/** The disclosure an unreadable milestone source reports (N-14, DEC-21). */
const MILESTONE_UNREADABLE_DISCLOSURE =
  "the milestone source is unreadable; the milestone rule was not applied";

/** The two surface-map codes step 4 raises (GH-437; AC-05). */
export const LINT_CHANGE_SURFACE_MAP_CODES = [
  "change.map.protected",
  "change.map.narrowed",
] as const;

/** One finding: the code, the field it names, the identifier it names and the reason. */
export type LintChangeFinding = {
  readonly code: LintChangeCode;
  readonly field: string;
  readonly identifier?: string;
  readonly detail: string;
};

/** One warning: never a gate, never echoed with a secret value. */
export type LintChangeWarning = {
  readonly kind: LintChangeWarningKind;
  readonly field: string;
  readonly detail: string;
};

/** One step's outcome; a skipped step ran nothing after the first failure. */
export type LintChangeStepReport = {
  readonly id: ContractLintStep;
  readonly status: "pass" | "fail" | "skipped";
  readonly findings: readonly LintChangeFinding[];
  readonly warnings: readonly LintChangeWarning[];
};

/** One work phase's effective scope, echoed for the reader. */
export type LintChangeScopeEntry = {
  readonly phase: string;
  readonly paths: readonly string[];
};

/** One flag an obligation names but the contract does not declare active (step 7). */
export type LintChangeEscalation = {
  readonly flag: string;
  readonly field: string;
  readonly detail: string;
};

/** The measures' declared guides; a warning line never changes the verdict (step 9). */
export type LintChangeMeasures = {
  readonly duplicateLineShareMax?: number;
  readonly wordsPerCriterionMax?: number;
  readonly noteWordsMax?: number;
};

/** The whole run's report: the step order, the codes, the warnings and the echoes. */
export type LintChangeReport = {
  readonly changeRef: string;
  readonly file: string;
  readonly verdict: "pass" | "fail";
  readonly reachedStep: ContractLintStep;
  readonly steps: readonly LintChangeStepReport[];
  readonly findings: readonly LintChangeFinding[];
  readonly warnings: readonly LintChangeWarning[];
  /**
   * Non-gating disclosures a warning kind does not cover (N-14): the milestone
   * source was unreadable, so the milestone rule was not applied. A disclosure
   * never changes the verdict.
   */
  readonly disclosures?: readonly string[];
  readonly counts: Readonly<Record<string, number>>;
  readonly finding?: string;
  readonly mirrors: { readonly mirrored: readonly string[]; readonly missing: readonly string[] };
  /** The surface-map read and the two rules' status (GH-437; AC-04, AC-05). */
  readonly map: SurfaceMapReport;
  readonly diff: { readonly status: "read" | "unreadable"; readonly paths: readonly string[] };
  readonly scope: readonly LintChangeScopeEntry[];
  readonly shape: {
    readonly phases: number;
    readonly activeFlags: readonly string[];
    readonly escalations: readonly LintChangeEscalation[];
  };
};

/** The one-file read the run starts from; `folder` is the change folder it lives in. */
export type LintChangeFileRead =
  | { readonly ok: true; readonly folder: string; readonly file: string; readonly bytes: string }
  | { readonly ok: false; readonly reason: "legacy"; readonly folder: string }
  | { readonly ok: false; readonly reason: "missing" }
  | { readonly ok: false; readonly reason: "unreadable"; readonly detail: string };

/** Everything the run reads; all I/O and every environment fact is injected. */
export type LintChangeRuntime = {
  readonly read: (changeRef: string) => LintChangeFileRead;
  readonly yaml: ContractYamlPort;
  readonly grammar: ChangeRegisterGrammar;
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
  readonly pathExists: (path: string) => boolean;
  /** The path/glob walk's own caps, disclosed beside the path step (N-15). */
  readonly pathCaps?: () => readonly string[];
  /** `undefined` is an unreadable diff: the diff rules are reported, never guessed. */
  readonly diff: readonly string[] | undefined;
  /**
   * The two surface-map revisions the map rules compare (GH-437; AC-04, AC-05):
   * the merge base's map and the change's committed tip, read at their refs and
   * never from the working tree. Absent reports the map unreadable, not empty.
   */
  readonly surfaceMap?: SurfaceMapRead;
  /**
   * The flags a delivered `change.classified` event signs without a revision:
   * the bare signature `blockers answer <ref> <item-ref> --flag <flag>` appends
   * (VFACT-23). A `contract classify` write carries a revision and never signs.
   */
  readonly signedFlags?: readonly string[];
  readonly secretScan: (value: string) => boolean;
  readonly shippedGeneratedBy: readonly string[];
  readonly writingCommit?: { readonly trailer: boolean };
  readonly mirrors: readonly { readonly argv: readonly string[]; readonly job: string }[];
  readonly gateNames: readonly string[];
  readonly milestone?: ContractMilestoneExpectation;
  /**
   * True when the change's creation record reads `deliveryMetadata: declared`
   * (GH-496). The command edge composes this from the change's own capsule
   * events; the pure lint never reads one. Absent is a contract created before
   * the marker and never forces adoption.
   */
  readonly deliveryMetadataDeclared?: boolean;
  /**
   * True when the milestone expectation could not be read (N-14, DEC-21): the
   * parse applies no milestone rule and the report discloses that it did not.
   */
  readonly milestoneUnreadable?: boolean;
  readonly measures?: LintChangeMeasures;
  /**
   * The offline reverse-index facts step 4 consults (GH-544 DEC-04). Absent
   * skips only the impact check in the paths step.
   */
  readonly impact?: ImpactFacts;
};

/** The outcome: the report, or a refusal that names its code and carries the report. */
export type LintChangeOutcome =
  | { readonly ok: true; readonly report: LintChangeReport }
  | {
      readonly ok: false;
      readonly code: string;
      readonly field?: string;
      readonly detail: string;
      readonly finding?: string;
      readonly remediationHint?: string;
      readonly writtenBytes: 0;
      readonly report?: LintChangeReport;
    };

const DEFAULT_DUPLICATE_LINE_SHARE_MAX = 0.25;
const DEFAULT_WORDS_PER_CRITERION_MAX = 40;
const DEFAULT_NOTE_WORDS_MAX = 120;

type StepRun = {
  readonly findings: readonly LintChangeFinding[];
  readonly warnings: readonly LintChangeWarning[];
};

const EMPTY_STEP: StepRun = { findings: [], warnings: [] };

const wordsOf = (text: string): number =>
  text
    .trim()
    .split(/\s+/u)
    .filter((word) => word.length > 0).length;

/**
 * The transformed-subject warning (GH-521 PH-04; AC-07).
 *
 * The authored title stays capitalised and is accepted by the lint. When its
 * transformed subject would be shorter than 20 characters it cannot carry a
 * readable summary, so the lint warns without changing the verdict.
 */
export const phaseSubjectWarnings = (document: ContractDocument): readonly LintChangeWarning[] =>
  document.work.phases
    .filter((phase) => phase.title.trim().length < 20)
    .map((phase) => ({
      kind: "change.phase.subject.weak" as const,
      field: `work.phases.${phase.id}.title`,
      detail: `the transformed subject for ${phase.id} would be ${phase.title.trim().length} characters`,
    }));

/**
 * The proof join (Appendix C step 3; AC-F4-2).
 *
 * Every criterion has an obligation, every obligation names its observable and
 * its predicate and resolves to a test or a command, every phase title is a verb
 * phrase with an object, and at most three notes each name a reader or are
 * archived. Exported as the pure rule the step runs.
 */
export const joinProofs = (document: ContractDocument): readonly LintChangeFinding[] => {
  const findings: LintChangeFinding[] = [];
  const obligations = document.proofs.obligations;
  for (const [index, criterion] of document.criteria.entries()) {
    if (obligations.some((obligation) => obligation.criterion === criterion.id)) continue;
    findings.push({
      code: "change.coverage.missing",
      field: `criteria[${String(index)}]`,
      identifier: criterion.id,
      detail: `the criterion ${criterion.id} has no proof obligation`,
    });
  }
  for (const [index, obligation] of obligations.entries()) {
    const field = `proofs.obligations[${String(index)}]`;
    const reported = new Set<string>();
    if (obligation.observable.trim().length === 0) {
      reported.add(`${field}.observable`);
      findings.push({
        code: "change.obligation.unpinned",
        field: `${field}.observable`,
        identifier: obligation.id,
        detail: `the obligation ${obligation.id} names no observable`,
      });
    }
    if (obligation.predicate.trim().length === 0) {
      reported.add(`${field}.predicate`);
      findings.push({
        code: "change.obligation.unpinned",
        field: `${field}.predicate`,
        identifier: obligation.id,
        detail: `the obligation ${obligation.id} names no predicate`,
      });
    }
    if (obligation.method === "test" && obligation.test === undefined) {
      reported.add(`${field}.test`);
      findings.push({
        code: "change.obligation.unpinned",
        field: `${field}.test`,
        identifier: obligation.id,
        detail: `the obligation ${obligation.id} resolves to no test`,
      });
    }
    if (obligation.method === "command" && obligation.command === undefined) {
      reported.add(`${field}.command`);
      findings.push({
        code: "change.obligation.unpinned",
        field: `${field}.command`,
        identifier: obligation.id,
        detail: `the obligation ${obligation.id} resolves to no command`,
      });
    }
    for (const issue of obligationGuardIssues(obligation, field)) {
      if (reported.has(issue.field)) continue;
      findings.push({
        code: issue.code,
        field: issue.field,
        identifier: obligation.id,
        detail: issue.detail,
      });
    }
  }
  const acceptanceInput = acceptancePhaseOrderInputOf(document);
  const acceptanceViolation =
    acceptancePhaseOrderViolation(acceptanceInput) ?? acceptanceTestPathViolation(acceptanceInput);
  if (acceptanceViolation !== undefined) {
    findings.push({
      code: "change.schema.invalid",
      field: acceptanceViolation.field,
      identifier: acceptanceViolation.phaseId,
      detail: acceptanceViolation.detail,
    });
  }
  for (const [index, phase] of document.work.phases.entries()) {
    const problem = phaseTitleViolation(phase.title);
    if (problem !== undefined) {
      findings.push({
        code: "change.phase.title.invalid",
        field: `work.phases[${String(index)}].title`,
        identifier: phase.id,
        detail: problem,
      });
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      // F-18, compact rule 2: a step's own path set lives inside its phase's.
      const stepProblem = checkStepPaths(
        phase,
        step,
        `work.phases[${String(index)}].steps[${String(stepIndex)}]`,
      );
      if (stepProblem === undefined) continue;
      findings.push({
        code:
          stepProblem.code === "change.coverage.missing"
            ? "change.coverage.missing"
            : "change.paths.out-of-scope",
        field: stepProblem.field,
        identifier: step.id,
        detail: stepProblem.detail,
      });
    }
  }
  const notes = document.notes ?? [];
  if (notes.length > CONTRACT_MAX_NOTES) {
    findings.push({
      code: "change.schema.invalid",
      field: "notes",
      detail: `at most ${String(CONTRACT_MAX_NOTES)} notes are declared`,
    });
  }
  for (const [index, note] of notes.entries()) {
    if (note.readBy !== undefined || note.archived === true) continue;
    findings.push({
      code: "change.schema.invalid",
      field: `notes[${String(index)}]`,
      detail: "a note names its reader or is archived, never neither",
    });
  }
  return findings;
};

/** One stored identifier with the field it sits in. */
type IdentifierEntry = { readonly token: string; readonly field: string };

/** Every stored identifier, in document order, step identifiers included. */
const identifierEntriesOf = (document: ContractDocument): readonly IdentifierEntry[] => {
  const entries: IdentifierEntry[] = [];
  const push = (token: string, field: string): void => {
    entries.push({ token, field });
  };
  for (const [index, criterion] of document.criteria.entries()) {
    push(criterion.id, `criteria[${String(index)}].id`);
  }
  for (const [index, fact] of document.facts.entries()) {
    push(fact.id, `facts[${String(index)}].id`);
  }
  for (const [index, decision] of document.decisions.taken.entries()) {
    push(decision.id, `decisions.taken[${String(index)}].id`);
  }
  for (const [index, question] of document.decisions.openQuestions.entries()) {
    push(question.id, `decisions.openQuestions[${String(index)}].id`);
  }
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    push(obligation.id, `proofs.obligations[${String(index)}].id`);
  }
  for (const [index, test] of document.proofs.tests.entries()) {
    push(test.id, `proofs.tests[${String(index)}].id`);
  }
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    push(phase.id, `work.phases[${String(phaseIndex)}].id`);
    for (const [stepIndex, step] of phase.steps.entries()) {
      push(step.id, `work.phases[${String(phaseIndex)}].steps[${String(stepIndex)}].id`);
    }
  }
  for (const [index, risk] of document.flags.risks.entries()) {
    push(risk.id, `flags.risks[${String(index)}].id`);
  }
  for (const [index, nonGoal] of document.goal.nonGoals.entries()) {
    push(nonGoal.id, `goal.nonGoals[${String(index)}].id`);
  }
  for (const [index, item] of document.goal.scope.interfaces.entries()) {
    push(item.id, `goal.scope.interfaces[${String(index)}].id`);
  }
  return entries;
};

/** One declared path with the field and phase that declare it. */
type DeclaredPath = {
  readonly entry: ContractPath;
  readonly field: string;
  readonly phase: string;
};

const declaredPathsOf = (document: ContractDocument): readonly DeclaredPath[] => {
  const declared: DeclaredPath[] = [];
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    for (const [index, entry] of phase.paths.entries()) {
      declared.push({
        entry,
        field: `work.phases[${String(phaseIndex)}].paths[${String(index)}]`,
        phase: phase.id,
      });
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      for (const [index, entry] of (step.paths ?? []).entries()) {
        declared.push({
          entry,
          field: `work.phases[${String(phaseIndex)}].steps[${String(stepIndex)}].paths[${String(index)}]`,
          phase: phase.id,
        });
      }
    }
  }
  const seen = new Set<string>();
  return declared.filter(({ entry }) => {
    if (seen.has(entry.path)) return false;
    seen.add(entry.path);
    return true;
  });
};

/** Whether a declared path covers a repository path by folder prefix or glob. */
const coversPath = (declared: string, target: string): boolean => {
  if (declared.endsWith("/")) return target.startsWith(declared);
  if (declared.includes("*") || declared.includes("?")) {
    // R-5: `?` is one character, so it is never widened to `*`.
    return globToRegExp(declared).test(target);
  }
  return false;
};

/** One command slot with the field and identifier that cite it. */
type SlotEntry = {
  readonly slot: ContractCommandSlot;
  readonly field: string;
  readonly identifier: string;
  readonly verify: boolean;
};

const slotEntriesOf = (document: ContractDocument): readonly SlotEntry[] => {
  const entries: SlotEntry[] = [];
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    for (const [index, slot] of phase.verify.entries()) {
      entries.push({
        slot,
        field: `work.phases[${String(phaseIndex)}].verify[${String(index)}]`,
        identifier: phase.id,
        verify: true,
      });
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      for (const [index, slot] of step.verify.entries()) {
        entries.push({
          slot,
          field: `work.phases[${String(phaseIndex)}].steps[${String(stepIndex)}].verify[${String(index)}]`,
          identifier: step.id,
          verify: true,
        });
      }
    }
  }
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    if (obligation.command === undefined) continue;
    entries.push({
      slot: obligation.command,
      field: `proofs.obligations[${String(index)}].command`,
      identifier: obligation.id,
      verify: false,
    });
  }
  return entries;
};

const sameArgv = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((token, index) => token === right[index]);

/** The effective scope echo: each phase's own paths union its steps' paths. */
const scopeOf = (document: ContractDocument): readonly LintChangeScopeEntry[] =>
  document.work.phases.map((phase) => {
    const paths: string[] = [];
    const add = (entry: ContractPath): void => {
      if (!paths.includes(entry.path)) paths.push(entry.path);
    };
    phase.paths.forEach(add);
    for (const step of phase.steps) effectiveStepPaths(phase, step).forEach(add);
    return { phase: phase.id, paths };
  });

/** The shape echo: the recomputed flag state and every escalation it records. */
const shapeOf = (document: ContractDocument): LintChangeReport["shape"] => {
  const active = new Set(document.flags.active);
  const escalations: LintChangeEscalation[] = [];
  for (const obligation of document.proofs.obligations) {
    if (obligation.addedBy === undefined || active.has(obligation.addedBy)) continue;
    escalations.push({
      flag: obligation.addedBy,
      field: "flags.active",
      detail: `the obligation ${obligation.id} was added by ${obligation.addedBy}, which the contract does not declare active`,
    });
  }
  return {
    phases: document.work.phases.length,
    activeFlags: [...document.flags.active],
    escalations,
  };
};

/** The bounded file-read refusal. */
const readRefusal = (read: LintChangeFileRead): LintChangeOutcome => {
  if (read.ok) throw new Error("a successful read is not a refusal");
  if (read.reason === "legacy") {
    return {
      ok: false,
      code: "change.file.legacy",
      detail: "the change folder is on the earlier shape; no contract is stored in it",
      remediationHint: changeFolderRecoveryGuidance(read.folder),
      writtenBytes: 0,
    };
  }
  if (read.reason === "missing") {
    return {
      ok: false,
      code: "lint.target.missing",
      detail: "the change folder holds no chg-<ref>-contract.yaml",
      writtenBytes: 0,
    };
  }
  return {
    ok: false,
    code: "lint.document.unreadable",
    detail: `the contract file is not readable (${read.detail})`,
    writtenBytes: 0,
  };
};

/**
 * The delivery metadata rule (GH-496, AC-02): a contract whose creation record
 * declares the metadata carries both keys, and whenever a changeType and a
 * deliveryRequest are stored the title's conventional prefix agrees with the
 * changeType. The parser already enforces the closed nested shape, the
 * dependency pair, the bounds and the non-empty rule at read and write; this
 * rule adds the creation requirement and the prefix agreement.
 */
const deliveryMetadataFindings = (
  document: ContractDocument,
  declared: boolean,
): readonly LintChangeFinding[] => {
  const findings: LintChangeFinding[] = [];
  if (declared) {
    for (const key of CONTRACT_REQUIRED_DELIVERY_KEYS) {
      if (document[key] === undefined) {
        findings.push({
          code: "change.schema.invalid",
          field: key,
          detail: `the creation record declares the delivery metadata; ${key} is required`,
        });
      }
    }
  }
  if (document.changeType !== undefined && document.deliveryRequest !== undefined) {
    const header = parseLandingHeader(document.deliveryRequest.title);
    if (header === undefined || header.type !== document.changeType) {
      findings.push({
        code: "change.schema.invalid",
        field: "deliveryRequest.title",
        detail: `the deliveryRequest title prefix ${header?.type ?? "<none>"} does not agree with changeType ${document.changeType}`,
      });
    }
  }
  return findings;
};

/** Step 1: the byte cap, the pinned parse, the schema and the compact stored form. */ const parseStep =
  (
    runtime: LintChangeRuntime,
    bytes: string,
  ): { readonly findings: readonly LintChangeFinding[]; readonly document?: ContractDocument } => {
    const budget = checkContractBytes(bytes);
    if (budget !== undefined) return { findings: [budget] };
    const port = runtime.yaml.parse(bytes);
    if (!port.ok) {
      return {
        findings: [
          {
            code: "change.schema.invalid",
            field: port.reason === "duplicate-key" ? (port.field ?? "<document>") : "<document>",
            detail:
              port.reason === "duplicate-key"
                ? "a duplicate key is refused, never last-wins"
                : "the document does not parse as YAML 1.2",
          },
        ],
      };
    }
    const parsed = parseContractValue(port.value, {
      // N-14: an unknown milestone expectation is `undefined` (no rule applies),
      // never the synthetic known fact `{ required: false }`.
      ...(runtime.milestone === undefined ? {} : { milestone: runtime.milestone }),
    });
    if (!parsed.ok) {
      return {
        findings: parsed.failures.map((failure) => ({
          code: failure.code,
          field: failure.field,
          detail: failure.detail,
        })),
      };
    }
    const compact = compactContract(parsed.document, { gateNames: runtime.gateNames });
    if (!compact.ok) {
      return {
        findings: compact.failures.map((failure) => ({
          code: failure.code,
          field: failure.field,
          detail: failure.detail,
        })),
      };
    }
    // F-18: compact rules 2 and 3 are stored-form rules. The tool emits the compact
    // form, so stored bytes that are not that form are refused rather than
    // silently accepted with the intermediate discarded.
    if (emitContractDocument(compact.document) !== bytes) {
      return {
        findings: [
          {
            code: "change.canonical.diverges",
            field: "<document>",
            detail: "the stored document is not the compact form the tool emits",
          },
        ],
        document: parsed.document,
      };
    }
    // F-18, compact rule 3: two inline copies of one command that disagree on the
    // expected exit are refused.
    const inline = new Map<string, number>();
    const inlineSlots: { readonly argv: readonly string[]; readonly exit: number }[] = [];
    const collectInline = (slots: readonly ContractCommandSlot[]): void => {
      for (const slot of slots) {
        if (slot.kind !== "spec") continue;
        inlineSlots.push({ argv: slot.spec.argv, exit: slot.spec.expect?.exit ?? 0 });
      }
    };
    for (const phase of parsed.document.work.phases) {
      collectInline(phase.verify);
      for (const step of phase.steps) collectInline(step.verify);
    }
    for (const obligation of parsed.document.proofs.obligations) {
      if (obligation.command !== undefined) collectInline([obligation.command]);
    }
    for (const slot of inlineSlots) {
      const key = slot.argv.join(" ");
      const previous = inline.get(key);
      if (previous !== undefined && previous !== slot.exit) {
        return {
          findings: [
            {
              code: "change.canonical.diverges",
              field: "work.commands",
              detail: `the command ${key} is declared inline twice with exits ${String(previous)} and ${String(slot.exit)}`,
            },
          ],
          document: parsed.document,
        };
      }
      inline.set(key, slot.exit);
    }
    return { findings: [], document: parsed.document };
  };

/** Step 2: the grammar, the duplicate rule and every reference. */
const identifierStep = (
  runtime: LintChangeRuntime,
  document: ContractDocument,
): readonly LintChangeFinding[] => {
  const findings: LintChangeFinding[] = [];
  const entries = identifierEntriesOf(document);
  for (const { token, field } of entries) {
    for (const issue of identifierViolations(token, runtime.grammar, field)) {
      findings.push({
        code: "change.schema.invalid",
        field: issue.field,
        identifier: token,
        detail: issue.detail,
      });
    }
  }
  const firstSeen = new Map<string, string>();
  for (const { token, field } of entries) {
    const seenAt = firstSeen.get(token);
    if (seenAt === undefined) {
      firstSeen.set(token, field);
      continue;
    }
    findings.push({
      code: "change.id.duplicate",
      field,
      identifier: token,
      detail: `${token} is stored more than once (first at ${seenAt})`,
    });
  }

  const criteria = new Set(document.criteria.map((criterion) => criterion.id));
  const tests = new Set(document.proofs.tests.map((test) => test.id));
  const phases = new Set(document.work.phases.map((phase) => phase.id));
  const commands = new Set((document.work.commands ?? []).map((definition) => definition.name));
  const known = new Set(entries.map((entry) => entry.token));

  const unresolved = (field: string, identifier: string, detail: string): void => {
    findings.push({ code: "change.ref.unresolved", field, identifier, detail });
  };
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    const field = `proofs.obligations[${String(index)}]`;
    if (!criteria.has(obligation.criterion)) {
      unresolved(
        `${field}.criterion`,
        obligation.id,
        `${obligation.criterion} is not a declared criterion`,
      );
    }
    if (obligation.test !== undefined && !tests.has(obligation.test)) {
      unresolved(`${field}.test`, obligation.id, `${obligation.test} is not a declared test`);
    }
    const command = obligation.command;
    if (command !== undefined && command.kind === "cite" && !commands.has(command.name)) {
      unresolved(
        `${field}.command.cite`,
        obligation.id,
        `${command.name} is not a declared command`,
      );
    }
  }
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    const field = `work.phases[${String(phaseIndex)}]`;
    for (const [index, cited] of phase.criteria.entries()) {
      if (criteria.has(cited)) continue;
      unresolved(
        `${field}.criteria[${String(index)}]`,
        phase.id,
        `${cited} is not a declared criterion`,
      );
    }
    for (const [index, dependency] of phase.dependsOn.entries()) {
      if (phases.has(dependency)) continue;
      unresolved(
        `${field}.dependsOn[${String(index)}]`,
        phase.id,
        `${dependency} is not a declared phase`,
      );
    }
    for (const [stepIndex, step] of phase.steps.entries()) {
      const stepField = `${field}.steps[${String(stepIndex)}]`;
      const parent = parseStepIdentifier(step.id);
      if (parent === undefined) {
        findings.push({
          code: "change.schema.invalid",
          field: `${stepField}.id`,
          identifier: step.id,
          detail: "a step identifier is PH-<nn>-S<nn>",
        });
      } else if (parent.parent !== phase.id) {
        unresolved(`${stepField}.id`, step.id, `${step.id} names no phase of this contract`);
      }
      for (const [index, cited] of (step.cites ?? []).entries()) {
        if (known.has(cited)) continue;
        unresolved(`${stepField}.cites[${String(index)}]`, step.id, `${cited} resolves to nothing`);
      }
      for (const [index, slot] of step.verify.entries()) {
        if (slot.kind !== "cite" || commands.has(slot.name)) continue;
        unresolved(
          `${stepField}.verify[${String(index)}].cite`,
          step.id,
          `${slot.name} is not a declared command`,
        );
      }
    }
    for (const [index, slot] of phase.verify.entries()) {
      if (slot.kind !== "cite" || commands.has(slot.name)) continue;
      unresolved(
        `${field}.verify[${String(index)}].cite`,
        phase.id,
        `${slot.name} is not a declared command`,
      );
    }
  }
  return findings;
};

/** Step 4: existence, the diff's scope and the unchanged write paths. */
const pathStep = (
  runtime: LintChangeRuntime,
  document: ContractDocument,
  folder: string,
): StepRun => {
  const findings: LintChangeFinding[] = [];
  const warnings: LintChangeWarning[] = [];
  const declared = declaredPathsOf(document);
  // The change folder is repository-relative in the diff; the read's folder may
  // be absolute, so both sides are normalised (F-20).
  const root = runtime.worktreeRoot.endsWith("/")
    ? runtime.worktreeRoot.slice(0, -1)
    : runtime.worktreeRoot;
  const folderRelative =
    folder === root ? "" : folder.startsWith(`${root}/`) ? folder.slice(root.length + 1) : folder;
  for (const { entry, field, phase } of declared) {
    // A glob exists when it matches at least one path; the injected
    // `pathExists` is the production walk that answers that (F-20).
    if (entry.edit !== "add" && entry.edit !== "delete" && !runtime.pathExists(entry.path)) {
      findings.push({
        code: "change.ref.unresolved",
        field: `${field}.path`,
        identifier: phase,
        detail: `the declared path ${entry.path} exists nowhere and is not declared add or delete`,
      });
    }
  }
  const diff = runtime.diff;
  if (diff !== undefined) {
    // N-1: before delivery starts no declared write path can be in the diff, so
    // the unmodified rule would refuse every freshly written contract. The rule
    // applies once at least one declared write path is modified (delivery has
    // started); until then the pre-delivery state is disclosed, never failed.
    const writeEntries = declared.filter(({ entry }) => entry.access === "write");
    const deliveryStarted = writeEntries.some(({ entry }) =>
      diff.some((path) => path === entry.path || coversPath(entry.path, path)),
    );
    if (deliveryStarted) {
      for (const { entry, field, phase } of writeEntries) {
        if (diff.some((path) => path === entry.path || coversPath(entry.path, path))) continue;
        findings.push({
          code: "change.paths.unmodified",
          field,
          identifier: phase,
          detail: `the declared write path ${entry.path} is unchanged in the diff`,
        });
      }
    } else if (writeEntries.length > 0) {
      warnings.push({
        kind: "change.paths.not-started",
        field: "work",
        detail:
          "no declared write path is in the diff yet; the unmodified rule applies once delivery has started",
      });
    }
    for (const path of diff) {
      if (folderRelative.length > 0) {
        if (path === folderRelative || path.startsWith(`${folderRelative}/`)) continue;
      }
      if (declared.some(({ entry }) => entry.path === path)) continue;
      if (declared.some(({ entry }) => coversPath(entry.path, path))) {
        warnings.push({
          kind: "change.paths.undeclared",
          field: path,
          detail: `the diff touches ${path} inside the declared scope but not by exact name`,
        });
        continue;
      }
      findings.push({
        code: "change.paths.out-of-scope",
        field: path,
        detail: `the diff touches ${path} outside every declared path`,
      });
    }
  }
  if (runtime.impact !== undefined) {
    const impact = runtime.impact;
    let lookedUp = false;
    const observed: ImpactFacts = {
      ...impact,
      referencesOf: (identifiers) => {
        lookedUp = true;
        return impact.referencesOf(identifiers);
      },
    };
    for (const pin of evaluateImpactPins({
      ...impactInputOf(document),
      facts: observed,
    })) {
      findings.push({
        code: "change.impact.undeclared",
        field: pin.path,
        identifier: pin.identifier,
        detail: impactPinDetail(pin),
      });
    }
    const diagnostics = lookedUp ? impact.diagnostics?.() : undefined;
    if (diagnostics !== undefined) {
      const detail = impactBoundsDetail(diagnostics, impact.corpusFileCap);
      if (detail.length > 0) {
        warnings.push({
          kind: "change.impact.bounded",
          field: "work",
          detail,
        });
      }
    }
  }
  const caps = runtime.pathCaps?.() ?? [];
  if (caps.length > 0) {
    warnings.push({ kind: "change.paths.capped", field: "work", detail: caps.join("; ") });
  }
  return { findings, warnings };
};

/** Step 5: the policy decision, the tracker hint and the CI mirror. */
const commandStep = (
  runtime: LintChangeRuntime,
  document: ContractDocument,
): StepRun & { readonly mirrored: readonly string[]; readonly missing: readonly string[] } => {
  const findings: LintChangeFinding[] = [];
  const warnings: LintChangeWarning[] = [];
  const mirrored: string[] = [];
  const missing: string[] = [];
  const commands = new Map(
    (document.work.commands ?? []).map((definition) => [definition.name, definition.spec]),
  );

  const vector = (slot: ContractCommandSlot): ContractCommandSpec | undefined => {
    if (slot.kind === "spec") return slot.spec;
    if (slot.kind === "cite") return commands.get(slot.name);
    return undefined;
  };

  for (const { slot, field, identifier, verify } of slotEntriesOf(document)) {
    const spec = vector(slot);
    if (spec === undefined) continue;
    const decision = decideCommandPolicy({
      argv: spec.argv,
      cwd: spec.cwd,
      origin: spec.origin,
      allowlist: runtime.allowlist,
      worktreeRoot: runtime.worktreeRoot,
    });
    if (!decision.allowed) {
      findings.push({ code: decision.code, field, identifier, detail: decision.detail });
      continue;
    }
    if (spec.origin === "tracker") {
      const named = runtime.gateNames.includes(spec.argv.join(" "));
      const existingTest = spec.argv.some((token) => runtime.pathExists(token));
      if (!named && !existingTest) {
        findings.push({
          code: "change.command.not-allowed",
          field,
          identifier,
          detail: "a tracker-origin command names no known gate and no existing test path",
        });
      }
    }
    if (!verify) continue;
    const joined = spec.argv.join(" ");
    if (runtime.mirrors.some((mirror) => sameArgv(mirror.argv, spec.argv))) {
      mirrored.push(joined);
      continue;
    }
    missing.push(joined);
    warnings.push({
      kind: "ci-mirror-missing",
      field,
      detail: `the verify command ${joined} names no mirrored CI job`,
    });
  }
  return { findings, warnings, mirrored, missing };
};

/** Step 6: every persisted string, naming the field and never the value. */
const secretStep = (
  runtime: LintChangeRuntime,
  document: ContractDocument,
): readonly LintChangeFinding[] =>
  contractScanStrings(document)
    .filter((entry) => runtime.secretScan(entry.value))
    .map((entry) => ({
      code: "change.secret.detected" as const,
      field: entry.field,
      detail: "a persisted string carries a secret; the value is never echoed",
    }));

/** Step 8: the writing command, the commit trailer and the byte-for-byte re-emission. */
const provenanceStep = (
  runtime: LintChangeRuntime,
  document: ContractDocument,
  bytes: string,
): readonly LintChangeFinding[] => {
  const findings: LintChangeFinding[] = [];
  const separator = document.generatedBy.lastIndexOf("@");
  const command = separator === -1 ? undefined : document.generatedBy.slice(0, separator);
  if (command === undefined || !runtime.shippedGeneratedBy.includes(command)) {
    findings.push({
      code: "change.provenance.missing",
      field: "generatedBy",
      detail: `the generatedBy ${document.generatedBy} names no shipped command`,
    });
  }
  if (runtime.writingCommit !== undefined && !runtime.writingCommit.trailer) {
    findings.push({
      code: "change.provenance.missing",
      field: "<commit>",
      detail: "the commit that wrote the contract carries no tool trailer",
    });
  }
  if (emitContractDocument(document) !== bytes) {
    findings.push({
      code: "change.canonical.diverges",
      field: "<document>",
      detail: "the stored bytes do not re-emit canonically; the file was edited by hand",
    });
  }
  return findings;
};

/** Step 9: the measures, as warnings that never change the verdict. */
const measureStep = (
  runtime: LintChangeRuntime,
  document: ContractDocument,
  bytes: string,
): readonly LintChangeWarning[] => {
  const warnings: LintChangeWarning[] = [];
  const lines = bytes
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
  if (lines.length > 0) {
    const counts = new Map<string, number>();
    for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
    const duplicated = lines.filter((line) => (counts.get(line) ?? 0) > 1).length;
    const share = duplicated / lines.length;
    const max = runtime.measures?.duplicateLineShareMax ?? DEFAULT_DUPLICATE_LINE_SHARE_MAX;
    if (share > max) {
      warnings.push({
        kind: "measure",
        field: "<document>",
        detail: `the duplicate line share is ${(share * 100).toFixed(0)}% (guide ${(max * 100).toFixed(0)}%)`,
      });
    }
  }
  if (document.criteria.length > 0) {
    const total = document.criteria.reduce(
      (sum, criterion) => sum + wordsOf(criterion.statement),
      0,
    );
    const average = total / document.criteria.length;
    const max = runtime.measures?.wordsPerCriterionMax ?? DEFAULT_WORDS_PER_CRITERION_MAX;
    if (average > max) {
      warnings.push({
        kind: "measure",
        field: "criteria",
        detail: `a criterion averages ${average.toFixed(0)} words (guide ${String(max)})`,
      });
    }
  }
  const noteMax = runtime.measures?.noteWordsMax ?? DEFAULT_NOTE_WORDS_MAX;
  for (const [index, note] of (document.notes ?? []).entries()) {
    const words = wordsOf(note.text);
    if (words <= noteMax) continue;
    warnings.push({
      kind: "measure",
      field: `notes[${String(index)}].text`,
      detail: `the note carries ${String(words)} words (guide ${String(noteMax)})`,
    });
  }
  return warnings;
};

/**
 * Run the nine steps over one stored contract.
 *
 * The run stops at the first step that raises a finding, reports every step in
 * the declared order, and returns the report beside the first code. It writes
 * nothing: the gate event is the command edge's append, not the domain's.
 */
export const lintChange = (runtime: LintChangeRuntime, changeRef: string): LintChangeOutcome => {
  const read = runtime.read(changeRef);
  if (!read.ok) return readRefusal(read);

  const steps: LintChangeStepReport[] = [];
  const findings: LintChangeFinding[] = [];
  const warnings: LintChangeWarning[] = [];
  const mirrored: string[] = [];
  const missingMirrors: string[] = [];
  let document: ContractDocument | undefined;
  let reachedStep: ContractLintStep = CONTRACT_LINT_STEP_IDS[0];
  let failed = false;
  let mapReport: SurfaceMapReport = surfaceMapReport(runtime.surfaceMap, [
    ...LINT_CHANGE_SURFACE_MAP_CODES,
  ]);

  for (const stepId of CONTRACT_LINT_STEP_IDS) {
    if (failed) {
      steps.push({ id: stepId, status: "skipped", findings: [], warnings: [] });
      continue;
    }
    let run: StepRun = EMPTY_STEP;
    switch (stepId) {
      case "parse-and-schema": {
        const parsed = parseStep(runtime, read.bytes);
        const guardFailure = parsed.findings.find((finding) =>
          finding.field.startsWith("proofs.obligations"),
        );
        if (parsed.document === undefined && guardFailure !== undefined) {
          // AC-01: an obligation-guard refusal at the parse step writes no
          // report and no gate.outcome event; the refusal names field and id.
          return {
            ok: false,
            code: guardFailure.code,
            field: guardFailure.field,
            detail: `${read.file}: step parse-and-schema raised ${guardFailure.code} at ${guardFailure.field}: ${guardFailure.detail}`,
            remediationHint: changeFolderRecoveryGuidance(read.folder),
            writtenBytes: 0,
          };
        }
        document = parsed.document;
        const metadata =
          parsed.document === undefined || parsed.findings.length > 0
            ? []
            : deliveryMetadataFindings(parsed.document, runtime.deliveryMetadataDeclared === true);
        run = { findings: [...parsed.findings, ...metadata], warnings: [] };
        break;
      }
      case "identifiers":
        run =
          document === undefined
            ? EMPTY_STEP
            : { findings: identifierStep(runtime, document), warnings: [] };
        break;
      case "proof-join":
        run =
          document === undefined
            ? EMPTY_STEP
            : { findings: joinProofs(document), warnings: phaseSubjectWarnings(document) };
        break;
      case "paths": {
        if (document === undefined) {
          run = EMPTY_STEP;
          break;
        }
        // GH-437 AC-05: step 4 applies the two map rules from the merge-base
        // read, never from the working tree, and echoes the read's status.
        const mapVerdict = checkSurfaceMap({
          read: runtime.surfaceMap,
          changedPaths: runtime.diff ?? [],
          activeFlags: document.flags.active,
          signedFlags: runtime.signedFlags ?? [],
        });
        mapReport = mapVerdict.report;
        const paths = pathStep(runtime, document, read.folder);
        run = { findings: [...paths.findings, ...mapVerdict.findings], warnings: paths.warnings };
        break;
      }
      case "commands": {
        if (document === undefined) {
          run = EMPTY_STEP;
          break;
        }
        const outcome = commandStep(runtime, document);
        mirrored.push(...outcome.mirrored);
        missingMirrors.push(...outcome.missing);
        run = { findings: outcome.findings, warnings: outcome.warnings };
        break;
      }
      case "secrets":
        run =
          document === undefined
            ? EMPTY_STEP
            : { findings: secretStep(runtime, document), warnings: [] };
        break;
      case "shape": {
        if (document === undefined) {
          run = EMPTY_STEP;
          break;
        }
        const shape = shapeOf(document);
        run = {
          findings: [],
          warnings: shape.escalations.map((escalation) => ({
            kind: "flag-escalation" as const,
            field: escalation.field,
            detail: escalation.detail,
          })),
        };
        break;
      }
      case "provenance":
        run =
          document === undefined
            ? EMPTY_STEP
            : { findings: provenanceStep(runtime, document, read.bytes), warnings: [] };
        break;
      case "measures":
        run =
          document === undefined
            ? EMPTY_STEP
            : { findings: [], warnings: measureStep(runtime, document, read.bytes) };
        break;
    }
    steps.push({
      id: stepId,
      status: run.findings.length > 0 ? "fail" : "pass",
      findings: run.findings,
      warnings: run.warnings,
    });
    findings.push(...run.findings);
    warnings.push(...run.warnings);
    reachedStep = stepId;
    if (run.findings.length > 0) failed = true;
  }

  const counts: Record<string, number> = {};
  for (const finding of findings) counts[finding.code] = (counts[finding.code] ?? 0) + 1;
  const first = findings[0];
  const finding =
    first === undefined
      ? undefined
      : mechanicalFinding({ check: first.code, subject: first.field, section: reachedStep });
  const report: LintChangeReport = {
    changeRef,
    file: read.file,
    verdict: findings.length === 0 ? "pass" : "fail",
    reachedStep,
    steps,
    findings,
    warnings,
    ...(runtime.milestoneUnreadable === true
      ? { disclosures: [MILESTONE_UNREADABLE_DISCLOSURE] }
      : {}),
    counts,
    ...(finding === undefined ? {} : { finding }),
    mirrors: { mirrored, missing: missingMirrors },
    map: mapReport,
    diff:
      runtime.diff === undefined
        ? { status: "unreadable" as const, paths: [] }
        : { status: "read" as const, paths: [...runtime.diff] },
    scope: document === undefined ? [] : scopeOf(document),
    shape:
      document === undefined ? { phases: 0, activeFlags: [], escalations: [] } : shapeOf(document),
  };
  if (first === undefined) return { ok: true, report };
  const remediationHint =
    reachedStep === "parse-and-schema" && first.code === "change.schema.invalid"
      ? changeFolderRecoveryGuidance(read.folder)
      : undefined;
  return {
    ok: false,
    code: first.code,
    field: first.field,
    detail: `${read.file}: step ${reachedStep} raised ${first.code} at ${first.field}: ${first.detail}`,
    ...(finding === undefined ? {} : { finding }),
    ...(remediationHint === undefined ? {} : { remediationHint }),
    writtenBytes: 0,
    report,
  };
};
