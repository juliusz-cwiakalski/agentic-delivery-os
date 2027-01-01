/**
 * The `preflight <ref>` domain (GH-435 F-5; AC-F5-1..AC-F5-8, AC-F11-2,
 * AC-F12-1; DM-4, DM-5; Appendix D).
 *
 * An ordered list of checks over injected facts, run before any reader and again
 * at admission. Every check answers one question and reports every subject it
 * checked: the cited facts' paths and anchors exist, the cited versions resolve
 * through the injected resolver, every cited command ran once under the command
 * policy and met its expectation, every literal of the injected changed-literal
 * set is searched across the repository, its tests, its CI and its
 * documentation, every named gate exists in the CI configuration, every
 * criterion has a proof, and every check of a ticket's typed block has an
 * obligation.
 *
 * A miss is mechanical: it carries a deterministic `RFIND-` derived from the
 * check, its subject and the field, it never carries a materiality or a round,
 * and no finding store is written (the durable record is T4's). The run makes no
 * model, provider or network call: every I/O fact is injected, and the only
 * command execution is the injected policy runner over its own allowlist.
 *
 * A pass writes no artifact byte. The one thing a run records is the capsule's
 * non-gating `gate.outcome`, and that append is the command edge's, not this
 * module's.
 */
import {
  type CapsuleEvent,
  CONTRACT_COMMAND_ORIGINS,
  CONTRACT_MAX_BYTES,
  type ContractCommandSlot,
  type ContractDocument,
  type ContractFact,
  type ContractMilestoneExpectation,
} from "#contracts";
import {
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  acceptanceTestPathViolation,
} from "./acceptance-guard.js";
import {
  type CitedCommand,
  COMMAND_RUN_OUTCOMES,
  type CommandReviewerRecord,
  citedCommands,
  commandReviewerBundle,
} from "./command-policy.js";
import { changeFolderRecoveryGuidance } from "./contract-compatibility.js";
import {
  type ContractYamlPort,
  checkContractBytes,
  parseContractValue,
} from "./contract-document.js";
import { mechanicalFinding } from "./contract-write.js";
import {
  type RecordedGateOutcome,
  recordedGateOutcomeOf,
  recordedPathOnlyLintOutcome,
} from "./gate-reuse.js";
import {
  evaluateImpactPins,
  type ImpactFacts,
  impactBoundsDetail,
  impactInputOf,
  impactPinDetail,
} from "./impact-scan.js";
import { obligationGuardIssues } from "./obligation-status.js";
import { sha256Hex } from "./sha256.js";

/** The one gate-set identity a `preflight` run records (EVT-GATE-OUTCOME). */
export const PREFLIGHT_GATE_SET = "change.preflight.v1" as const;

/** The recorded lint gate-set identity admission reads beside preflight. */
const LINT_CHANGE_GATE_SET = "change.lint.v1" as const;

/** The two path-only lint reasons admission recognizes. */
const LINT_PATH_REASONS = ["change.paths.unmodified", "change.paths.out-of-scope"] as const;

/** The ordered checks, in the order the run reports them (Appendix D). */
export const PREFLIGHT_CHECK_IDS = [
  "citations",
  "versions",
  "commands",
  "literals",
  "gates",
  "obligations",
  "impact",
  "typed-block",
] as const;

/** One check identifier. */
export type PreflightCheckId = (typeof PREFLIGHT_CHECK_IDS)[number];

/** One check's status: a pass, a miss, an error or a declared absence. */
export const PREFLIGHT_CHECK_STATUSES = ["pass", "miss", "error", "skipped"] as const;

/** One check status. */
export type PreflightCheckStatus = (typeof PREFLIGHT_CHECK_STATUSES)[number];

/** The miss categories: the cited kind, or `coverage` for an unpinned obligation. */
export const PREFLIGHT_MISS_CATEGORIES = [
  "fact",
  "paths",
  "version",
  "command",
  "gate",
  "coverage",
  "impact",
  "typed-block",
] as const;

/** One miss category. */
export type PreflightMissCategory = (typeof PREFLIGHT_MISS_CATEGORIES)[number];

/** The declared `change` code a miss category raises (Appendix F). */
export const PREFLIGHT_MISS_CODES = {
  fact: "change.ref.unresolved",
  paths: "change.ref.unresolved",
  version: "change.ref.unresolved",
  command: "change.command.not-allowed",
  gate: "change.ref.unresolved",
  coverage: "change.coverage.missing",
  impact: "change.impact.undeclared",
  "typed-block": "change.coverage.missing",
} as const satisfies Readonly<Record<PreflightMissCategory, string>>;

/** One mechanical miss: the category, the field, the subject and the `RFIND-`. */
export type PreflightMiss = {
  readonly category: PreflightMissCategory;
  readonly code: string;
  readonly check: PreflightCheckId;
  readonly field: string;
  readonly subject: string;
  readonly detail: string;
  readonly finding: string;
  /** An off-allowlist cited command carries its policy decision id. */
  readonly decisionId?: string;
};

/** One literal's search result: each occurrence with its path and surface class. */
export const PREFLIGHT_LITERAL_SURFACES = ["repository", "tests", "ci", "documentation"] as const;

/** One literal surface class. */
export type PreflightLiteralSurface = (typeof PREFLIGHT_LITERAL_SURFACES)[number];

/** One occurrence of one changed literal. */
export type PreflightLiteralOccurrence = {
  readonly literal: string;
  readonly path: string;
  readonly surface: PreflightLiteralSurface;
};

/** One check's report: its subject, its status and what it checked. */
export type PreflightCheckReport = {
  readonly id: PreflightCheckId;
  readonly status: PreflightCheckStatus;
  readonly checked: number;
  readonly subject: string;
  readonly misses: readonly PreflightMiss[];
  readonly detail?: string;
  /** The measured check duration in milliseconds; zero when no clock is injected. */
  readonly durationMs?: number;
  /** Whether this run executed the check or replayed a cached passing result. */
  readonly disposition?: "re-run" | "reused";
};

/** The whole run's report (DM-5). */
export type PreflightReport = {
  readonly changeRef: string;
  readonly file: string;
  readonly verdict: "pass" | "fail";
  readonly checks: readonly PreflightCheckReport[];
  readonly misses: readonly PreflightMiss[];
  readonly finding?: string;
  /** Every command the run executed or refused, with its origin and result. */
  readonly commands: readonly CommandReviewerRecord[];
  readonly commandCounts: {
    readonly ran: number;
    readonly failed: number;
    readonly refused: number;
  };
  /** Every changed literal with every occurrence it was found at. */
  readonly literals: readonly PreflightLiteralOccurrence[];
  /**
   * Non-gating disclosures (N-14): the milestone source was unreadable, so the
   * milestone rule was not applied. A disclosure never changes the verdict.
   */
  readonly disclosures?: readonly string[];
  /** The `docs:` candidates the run proposes; the author writes the value. */
  readonly docProposals: readonly string[];
  /** The tree the run read, so an admission run names its base. */
  readonly tree: { readonly headSha?: string; readonly worktree: string };
  readonly counts: {
    readonly checked: number;
    readonly misses: number;
    readonly byCategory: Readonly<Record<string, number>>;
  };
};

/** The stored contract read the run starts from. */
export type PreflightFileRead =
  | { readonly ok: true; readonly folder: string; readonly file: string; readonly bytes: string }
  | { readonly ok: false; readonly reason: "legacy"; readonly folder: string }
  | { readonly ok: false; readonly reason: "missing" }
  | { readonly ok: false; readonly reason: "unreadable"; readonly detail: string };

/** One command the run asks the policy runner to execute. */
export type PreflightCommandRun = {
  readonly ran: boolean;
  readonly exitCode?: number;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly record: CommandReviewerRecord;
  readonly denial?: {
    readonly reason: string;
    readonly detail: string;
    readonly decisionId: string;
  };
};

/** A ticket's typed block, read through the tracker primitive and injected here. */
export const PREFLIGHT_TYPED_BLOCK_STATES = ["read", "absent", "malformed", "unreadable"] as const;

/** One typed-block state. */
export type PreflightTypedBlockState = (typeof PREFLIGHT_TYPED_BLOCK_STATES)[number];

/** One check a ticket's typed block names. */
export type PreflightTypedBlockCheck = {
  readonly id: string;
  readonly statement: string;
};

/** The typed-block facts the run consumes. */
export type PreflightTypedBlockFacts = {
  readonly state: PreflightTypedBlockState;
  readonly checks: readonly PreflightTypedBlockCheck[];
  readonly detail?: string;
};

/** One literal search's result: the occurrences and the caps it hit (F-33). */
export type PreflightLiteralSearch = {
  readonly occurrences: readonly PreflightLiteralOccurrence[];
  /** Files whose bytes were read and searched. */
  readonly filesRead: number;
  /** True when the 5,000-file cap stopped the walk early. */
  readonly truncated: boolean;
  /** Files skipped because they exceed the 256 KiB per-file cap. */
  readonly skippedOversized: number;
  /** Paths whose read threw; a literal inside them was not searched. */
  readonly unreadable: readonly string[];
};

/** Everything the run reads; every I/O and environment fact is injected. */
export type PreflightRuntime = {
  readonly read: (changeRef: string) => PreflightFileRead;
  readonly yaml: ContractYamlPort;
  readonly worktreeRoot: string;
  readonly headSha?: () => Promise<string | undefined>;
  readonly pathExists: (path: string) => boolean;
  /** The path/glob walk's own caps, disclosed beside the citations result (N-15). */
  readonly pathCaps?: () => readonly string[];
  /** Whether one `path#anchor` anchor resolves to the named symbol in that file. */
  readonly anchorResolves: (path: string, anchor: string) => boolean;
  /** The injected version resolver: the only version source, and never a registry. */
  readonly versionResolves: (version: string) => boolean;
  /** The policy runner: one execution per cited command, under the allowlist. */
  readonly runCommand: (cited: CitedCommand) => Promise<PreflightCommandRun>;
  /**
   * The injected changed-literal set, derived by the tool from the declared
   * paths and the diff. A thunk because the diff is a read: the domain awaits it
   * per run and never caches a set across runs.
   */
  readonly literals: (changeRef: string) => Promise<readonly string[]>;
  /**
   * The changed-literal derivation's own caps and any truncation, disclosed
   * beside the literals result (N-15). Absent discloses nothing.
   */
  readonly literalCaps?: () => readonly string[];
  /** The offline search over the four declared surfaces. */
  readonly searchLiteral: (literal: string) => PreflightLiteralSearch;
  /**
   * The literal-search scope and exclusion policy the injected
   * `searchLiteral` applies; it keys the cached literals result so a policy
   * change re-runs the check.
   */
  readonly literalSearchPolicy?: () => {
    readonly version: number;
    readonly roots: readonly {
      readonly root: string;
      readonly surface: PreflightLiteralSurface;
    }[];
    readonly exclusions: readonly string[];
  };
  /** The gate names the CI configuration declares. */
  readonly gateNames: readonly string[];
  /**
   * The ticket's typed block, when the composing edge has read one. A provider
   * resolves the per-change tracker read; a static value is used as it arrives.
   */
  readonly typedBlock?:
    | PreflightTypedBlockFacts
    | ((changeRef: string) => Promise<PreflightTypedBlockFacts>);
  /**
   * The milestone expectation the read enforces (F-5): the tracker/pm-notes
   * expectation, or a provider that resolves it per change. Absent imposes no
   * rule, so a read accepts the declared milestone.
   */
  readonly milestone?:
    | ContractMilestoneExpectation
    | ((changeRef: string) => Promise<ContractMilestoneExpectation | undefined>);
  /**
   * The offline reverse-index facts the impact check consults (GH-544 DEC-04).
   * Absent reports the check skipped visibly.
   */
  readonly impact?: ImpactFacts;
  /** Optional injected clock for per-check and per-command duration measurement. */
  readonly nowMs?: () => number;
  /**
   * The maximum cited commands in flight when the commands check runs. Absent
   * reads the shipped default 2; an integer >= 1 is required.
   */
  readonly maxConcurrentCommands?: number;
  /**
   * The runtime input fingerprint that keys cached per-check results; a
   * function receives the change ref and the check id being keyed.
   */
  readonly inputFingerprint?:
    | string
    | ((changeRef: string, checkId: string) => Promise<string> | string);
  /** The bounded disposable per-check result cache; absent runs every check fresh. */
  readonly checkCache?: {
    readonly get: (key: string) => string | undefined;
    readonly put: (key: string, value: string) => void;
  };
};

/** The outcome: the report, or the first miss as the command envelope's refusal. */
export type PreflightOutcome =
  | { readonly ok: true; readonly report: PreflightReport }
  | {
      readonly ok: false;
      readonly code: string;
      readonly field: string;
      readonly detail: string;
      readonly finding: string;
      readonly remediationHint?: string;
      readonly writtenBytes: 0;
      readonly report: PreflightReport;
    };

/** One recorded-outcome admission decision: admit or an actionable refusal. */
export type RecordedAdmissionDecision =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: string;
      readonly detail: string;
      readonly finding?: string;
    };

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const gatePassesAdmission = (verdict: unknown): boolean =>
  verdict === "pass" || verdict === "green" || verdict === "skipped";

/** The shipped cited-command concurrency cap when the runtime declares none. */
const DEFAULT_MAX_CONCURRENT_COMMANDS = 2;

/** The typed configuration key the cited-command concurrency cap is validated at. */
const MAX_CONCURRENT_COMMANDS_KEY = "verify.preflight-max-concurrent-commands";

const clockNow = (runtime: PreflightRuntime): number => runtime.nowMs?.() ?? 0;

/** A non-negative integer elapsed duration from the optional injected clock. */
const elapsedSince = (runtime: PreflightRuntime, startedAt: number): number => {
  const elapsed = Math.trunc((runtime.nowMs?.() ?? 0) - startedAt);
  return Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
};

/** The configured cap, or undefined when the declared value is outside its domain. */
const configuredMaxConcurrentCommands = (runtime: PreflightRuntime): number | undefined => {
  const configured = runtime.maxConcurrentCommands;
  if (configured === undefined) return DEFAULT_MAX_CONCURRENT_COMMANDS;
  return typeof configured === "number" && Number.isInteger(configured) && configured >= 1
    ? configured
    : undefined;
};

/**
 * Decide step done admission from the latest recorded `change.preflight.v1`
 * gate outcome and, when it admits, the latest recorded `change.lint.v1`
 * outcome (GH-543 DEC-01, API-3; GH-584 DEC-04).
 *
 * All recorded preflight gates pass, are green or are skipped: then read the
 * latest recorded lint outcome. A path-only red lint outcome (only non-passing
 * gate is step paths with reason `change.paths.unmodified` or
 * `change.paths.out-of-scope`) refuses `change.ref.unresolved` with a
 * deterministic mechanical finding: at the current HEAD it names
 * `jaiship contract path-sync <ref> --from-diff --role coder` when the optional
 * `pathOnlyMissClearable` fact is not false, while a false fact admits under
 * the preflight decision instead of naming a dead-end command; a stale
 * recorded head or a contract.written event after the lint outcome names
 * `jaiship lint change <ref>`. A non-passing preflight gate refuses with its
 * recorded gate id, its recorded reason, a deterministic mechanical RFIND- and
 * the next command `jaiship preflight <ref>`; no matching preflight outcome
 * refuses `change.ref.unresolved` naming that command. The optional
 * `currentHeadSha` fact production supplies enables the lint head comparison;
 * absent skips only that comparison so preflight-only callers stay
 * source-compatible. The optional `pathOnlyMissClearable` fact production
 * supplies narrows the current-head path-sync refusal so an emptying
 * reconciliation never advertises a dead-end command; absent keeps the
 * existing path-only refusal. The decision reads capsule events alone and
 * executes no cited command.
 */
export const recordedAdmissionDecision = (input: {
  readonly changeRef: string;
  readonly events: readonly CapsuleEvent[];
  /**
   * The current HEAD SHA production supplies; absent skips only the head
   * comparison so existing preflight-only callers stay source-compatible.
   */
  readonly currentHeadSha?: string;
  /**
   * Whether diff reconciliation can land the path-only miss without emptying a
   * phase; false admits under the preflight decision, absent keeps refusing.
   */
  readonly pathOnlyMissClearable?: boolean;
}): RecordedAdmissionDecision => {
  let latest: RecordedGateOutcome | undefined;
  let malformed = false;
  for (const event of input.events) {
    if (event.kind !== "gate.outcome") continue;
    if (!isRecordValue(event.payload)) continue;
    if (event.payload.gateSet !== PREFLIGHT_GATE_SET) continue;
    const outcome = recordedGateOutcomeOf(event.payload);
    if (outcome === undefined || outcome.gateSet !== PREFLIGHT_GATE_SET) {
      latest = undefined;
      malformed = true;
      continue;
    }
    latest = outcome;
    malformed = false;
  }
  const nextCommand = `jaiship preflight ${input.changeRef}`;
  if (malformed) {
    const gateId = "gate.outcome";
    const reason = "the recorded preflight outcome is malformed";
    const finding = mechanicalFinding({
      check: `${PREFLIGHT_GATE_SET}:admission`,
      subject: gateId,
      section: reason,
    });
    return {
      ok: false,
      code: "change.ref.unresolved",
      detail: `the latest recorded preflight outcome for ${input.changeRef} is not green at gate ${gateId}: ${reason}; next: ${nextCommand}`,
      finding,
    };
  }
  if (latest === undefined) {
    return {
      ok: false,
      code: "change.ref.unresolved",
      detail: `no recorded ${PREFLIGHT_GATE_SET} gate outcome exists for ${input.changeRef}; next: ${nextCommand}`,
    };
  }
  const nonPassing = latest.gates.find((gate) => !gatePassesAdmission(gate.verdict));
  if (latest.gates.length === 0) {
    const gateId = "gates";
    const reason = "no gates were recorded";
    const finding = mechanicalFinding({
      check: `${PREFLIGHT_GATE_SET}:admission`,
      subject: gateId,
      section: reason,
    });
    return {
      ok: false,
      code: "change.ref.unresolved",
      detail: `the latest recorded preflight outcome for ${input.changeRef} is red at gate ${gateId}: ${reason}; next: ${nextCommand}`,
      finding,
    };
  }
  if (nonPassing === undefined) {
    const lint = recordedPathOnlyLintOutcome({
      events: input.events,
      gateSet: LINT_CHANGE_GATE_SET,
      pathReasons: LINT_PATH_REASONS,
    });
    if (lint.status !== "path-only") return { ok: true };
    const gateId =
      typeof lint.blockingGateId === "string" && lint.blockingGateId.length > 0
        ? lint.blockingGateId
        : "paths";
    const code =
      typeof lint.blockingCode === "string" && lint.blockingCode.length > 0
        ? lint.blockingCode
        : "change.paths.unmodified";
    const finding = mechanicalFinding({
      check: `${LINT_CHANGE_GATE_SET}:admission`,
      subject: gateId,
      section: code,
    });
    const staleHead = input.currentHeadSha !== undefined && lint.headSha !== input.currentHeadSha;
    if (staleHead || lint.contractWrittenAfter) {
      const reason = lint.contractWrittenAfter
        ? "a contract write follows the recorded lint outcome"
        : `the recorded head ${lint.headSha ?? "<unknown>"} differs from the current head ${input.currentHeadSha ?? "<unknown>"}`;
      return {
        ok: false,
        code: "change.ref.unresolved",
        detail: `the latest recorded lint outcome for ${input.changeRef} is path-only red at gate ${gateId}: ${code} but stale (${reason}); next: jaiship lint change ${input.changeRef}`,
        finding,
      };
    }
    if (input.pathOnlyMissClearable === false) return { ok: true };
    return {
      ok: false,
      code: "change.ref.unresolved",
      detail: `the latest recorded lint outcome for ${input.changeRef} is path-only red at gate ${gateId}: ${code}; next: jaiship contract path-sync ${input.changeRef} --from-diff --role coder`,
      finding,
    };
  }
  const gateId =
    typeof nonPassing.gateId === "string" && nonPassing.gateId.length > 0
      ? nonPassing.gateId
      : "gate";
  const reason =
    typeof nonPassing.reason === "string" && nonPassing.reason.length > 0
      ? nonPassing.reason
      : typeof nonPassing.verdict === "string"
        ? nonPassing.verdict
        : "non-passing verdict";
  const finding = mechanicalFinding({
    check: `${PREFLIGHT_GATE_SET}:admission`,
    subject: gateId,
    section: reason,
  });
  return {
    ok: false,
    code: "change.ref.unresolved",
    detail: `the latest recorded preflight outcome for ${input.changeRef} is red at gate ${gateId}: ${reason}; next: ${nextCommand}`,
    finding,
  };
};

/** A literal nothing shorter than this is worth searching. */
const MIN_LITERAL_LENGTH = 4;

/**
 * The path segments that name no behaviour, so they are never a changed literal.
 *
 * A search for `index` or `test` reports noise rather than a literal a change
 * moved, so the derivation skips them.
 */
const GENERIC_LITERALS = new Set([
  "index",
  "main",
  "test",
  "tests",
  "types",
  "type",
  "util",
  "utils",
  "lib",
  "src",
  "dist",
  "docs",
  "doc",
  "spec",
  "specs",
  "fixture",
  "fixtures",
  "helpers",
  "helper",
  "config",
  "contract",
  "package",
  "readme",
  "changelog",
]);

/** A search set larger than this is the change's own contract prose, not a literal. */
export const MAX_CHANGED_LITERALS = 40;

/**
 * The path-derived literal set is capped too (R-3, NFR-7): each literal costs
 * one worktree walk, so an uncapped set grows the preflight linearly with the
 * number of changed files. The cap is disclosed beside the changed-line cap.
 */
export const MAX_PATH_LITERALS = 40;

/** The disclosure an unreadable milestone source reports (N-14, DEC-21). */
const MILESTONE_UNREADABLE_DISCLOSURE =
  "the milestone source is unreadable; the milestone rule was not applied";

/** The envelope's reported literal occurrences are capped and the cap named (N-10). */
export const MAX_PREFLIGHT_LITERAL_OCCURRENCES = 200;

/**
 * Derive the changed-literal set from the change's declared paths and its diff.
 *
 * The set is the change's own path-distinguishing tokens: each changed path's
 * file stem, minus the generic stems. It is a pure function of the two injected
 * facts — there is no
 * contract field that could carry it (the closed schema refuses one), so a
 * contract cannot widen or narrow what the search covers.
 */
export type DerivedChangedLiterals = {
  readonly literals: readonly string[];
  /** True when the changed-line cap stopped the derivation early (N-15). */
  readonly truncated: boolean;
  /** True when the path-derived cap stopped the derivation early (R-3). */
  readonly pathTruncated: boolean;
};

/** Derive the changed-literal set and report whether the line cap truncated it. */
export const deriveChangedLiteralsReport = (input: {
  readonly declaredPaths: readonly string[];
  readonly diff: readonly string[];
  /** The changed lines of the diff (F-23): identifiers changed inside a file. */
  readonly changedLines?: readonly string[];
}): DerivedChangedLiterals => {
  const literals = new Set<string>();
  let truncated = false;
  let pathTruncated = false;
  const add = (value: string): boolean => {
    const token = value.trim();
    if (token.length < MIN_LITERAL_LENGTH) return false;
    if (GENERIC_LITERALS.has(token.toLowerCase())) return false;
    if (/^[0-9]+$/u.test(token)) return false;
    if (literals.has(token)) return false;
    literals.add(token);
    return true;
  };
  let pathLiterals = 0;
  for (const path of [...input.declaredPaths, ...input.diff]) {
    const segments = path.split("/").filter((segment) => segment.length > 0);
    const base = segments[segments.length - 1] ?? "";
    // A file's stem is its distinguishing token; the extension chain and the
    // directory names are shared across the repository and would only report
    // noise, so they are never a literal.
    const dot = base.indexOf(".");
    // R-3: the path-derived set is capped so one worktree walk per literal
    // cannot grow the preflight linearly with the number of changed files.
    if (pathLiterals >= MAX_PATH_LITERALS) {
      pathTruncated = true;
      break;
    }
    if (add(dot > 0 ? base.slice(0, dot) : base)) pathLiterals += 1;
  }
  // F-23: a literal changed inside a file is searched too, not only a changed
  // file name. The line's identifiers are the candidates; the generic and
  // numeric filters apply unchanged. The cap counts only the literals the
  // changed lines add, so documentation and generated file names cannot spend
  // it before the change's own code literals are reached.
  let lineLiterals = 0;
  for (const line of input.changedLines ?? []) {
    for (const token of line.match(/[A-Za-z_][A-Za-z0-9_-]{3,}/gu) ?? []) {
      if (lineLiterals >= MAX_CHANGED_LITERALS) {
        truncated = true;
        break;
      }
      if (add(token)) lineLiterals += 1;
    }
    if (lineLiterals >= MAX_CHANGED_LITERALS) {
      truncated = true;
      break;
    }
  }
  return {
    literals: [...literals].sort((left, right) => left.localeCompare(right, "en")),
    truncated,
    pathTruncated,
  };
};

export const deriveChangedLiterals = (input: {
  readonly declaredPaths: readonly string[];
  readonly diff: readonly string[];
  readonly changedLines?: readonly string[];
}): readonly string[] => deriveChangedLiteralsReport(input).literals;

/** The `path#anchor` parts of one citation, or the path alone. */
export const citationParts = (citation: string): { path: string; anchor?: string } => {
  const hash = citation.indexOf("#");
  if (hash <= 0) return { path: citation };
  const anchor = citation.slice(hash + 1);
  return anchor.length === 0
    ? { path: citation.slice(0, hash) }
    : { path: citation.slice(0, hash), anchor };
};

/** Every cited path of one fact: a single target or a list of them. */
const factTargets = (fact: ContractFact): readonly string[] =>
  typeof fact.check.target === "string" ? [fact.check.target] : fact.check.target;

const miss = (input: {
  readonly category: PreflightMissCategory;
  readonly check: PreflightCheckId;
  readonly field: string;
  readonly subject: string;
  readonly detail: string;
  readonly decisionId?: string;
}): PreflightMiss => ({
  category: input.category,
  code: PREFLIGHT_MISS_CODES[input.category],
  check: input.check,
  field: input.field,
  subject: input.subject,
  detail: input.detail,
  finding: mechanicalFinding({
    check: `${input.check}:${input.category}`,
    subject: input.subject,
    section: input.field,
  }),
  ...(input.decisionId === undefined ? {} : { decisionId: input.decisionId }),
});

/**
 * F-38/DM-4: the envelope-only `RFIND-` is derived from the miss's own identity
 * (a digest modulo 89) and is issued in run order, so the same miss keeps its
 * identifier whatever else is in the run. A same-change collision between two
 * different misses is possible and is not refused: the identifier is a display
 * identity, unique within one command envelope and not guaranteed unique across
 * a change's history. NFR-12 governs stored identifiers only.
 */
/** The bounded read refusal: a missing or unreadable contract is not a miss list. */
const readRefusal = (read: PreflightFileRead): PreflightOutcome => {
  const report: PreflightReport = {
    changeRef: "",
    file: "",
    verdict: "fail",
    checks: PREFLIGHT_CHECK_IDS.map((id) => ({
      id,
      status: "skipped" as const,
      checked: 0,
      subject: "",
      misses: [],
      durationMs: 0,
    })),
    misses: [],
    commands: [],
    commandCounts: { ran: 0, failed: 0, refused: 0 },
    literals: [],
    docProposals: [],
    tree: { worktree: "" },
    counts: { checked: 0, misses: 0, byCategory: {} },
  };
  if (read.ok) throw new Error("a successful read is not a refusal");
  if (read.reason === "legacy") {
    return {
      ok: false,
      code: "change.file.legacy",
      field: "<file>",
      detail: "the change folder is on the earlier shape; no contract is stored in it",
      finding: mechanicalFinding({
        check: "preflight:target",
        subject: "contract",
        section: "legacy",
      }),
      remediationHint: changeFolderRecoveryGuidance(read.folder),
      writtenBytes: 0,
      report,
    };
  }
  if (read.reason === "missing") {
    return {
      ok: false,
      code: "change.ref.unresolved",
      field: "<file>",
      detail: "the change folder holds no chg-<ref>-contract.yaml",
      finding: mechanicalFinding({
        check: "preflight:target",
        subject: "contract",
        section: "missing",
      }),
      writtenBytes: 0,
      report,
    };
  }
  return {
    ok: false,
    code: "change.ref.unresolved",
    field: "<file>",
    detail: `the contract file is not readable (${read.detail})`,
    finding: mechanicalFinding({
      check: "preflight:target",
      subject: "contract",
      section: "unreadable",
    }),
    writtenBytes: 0,
    report,
  };
};

/** The configuration refusal: an invalid concurrency cap stops before any check runs. */
const invalidConfigRefusal = (
  runtime: PreflightRuntime,
  changeRef: string,
  file: string,
): PreflightOutcome => {
  const detail = `${MAX_CONCURRENT_COMMANDS_KEY} must be an integer >= 1; received ${String(runtime.maxConcurrentCommands)}`;
  const finding = mechanicalFinding({
    check: "preflight:config",
    subject: MAX_CONCURRENT_COMMANDS_KEY,
    section: "config.value.invalid",
  });
  const report: PreflightReport = {
    changeRef,
    file,
    verdict: "fail",
    checks: PREFLIGHT_CHECK_IDS.map((id) => ({
      id,
      status: "skipped" as const,
      checked: 0,
      subject: "",
      misses: [],
      durationMs: 0,
    })),
    misses: [],
    commands: [],
    commandCounts: { ran: 0, failed: 0, refused: 0 },
    literals: [],
    docProposals: [],
    tree: { worktree: runtime.worktreeRoot },
    counts: { checked: 0, misses: 0, byCategory: {} },
  };
  return {
    ok: false,
    code: "config.value.invalid",
    field: MAX_CONCURRENT_COMMANDS_KEY,
    detail,
    finding,
    writtenBytes: 0,
    report,
  };
};

/** The citations check (AC-F5-1): every cited path exists and every anchor resolves. */
const citationCheck = (
  runtime: PreflightRuntime,
  document: ContractDocument,
): { readonly report: PreflightCheckReport; readonly proposals: readonly string[] } => {
  const misses: PreflightMiss[] = [];
  let checked = 0;
  for (const [index, fact] of document.facts.entries()) {
    if (fact.check.kind !== "read") continue;
    for (const [targetIndex, target] of factTargets(fact).entries()) {
      checked += 1;
      const parts = citationParts(target);
      const field =
        typeof fact.check.target === "string"
          ? `facts[${String(index)}].check.target`
          : `facts[${String(index)}].check.target[${String(targetIndex)}]`;
      if (!runtime.pathExists(parts.path)) {
        misses.push(
          miss({
            category: "fact",
            check: "citations",
            field,
            subject: target,
            detail: `the cited path ${parts.path} exists nowhere`,
          }),
        );
        continue;
      }
      if (parts.anchor !== undefined && !runtime.anchorResolves(parts.path, parts.anchor)) {
        misses.push(
          miss({
            category: "fact",
            check: "citations",
            field,
            subject: target,
            detail: `the anchor ${parts.anchor} resolves to no symbol in ${parts.path}`,
          }),
        );
      }
    }
  }
  // The proposals are the `docs:` candidates: the current-truth pages the change
  // touches, proposed and never written by this run.
  const proposals = [
    ...new Set(
      document.work.phases
        .flatMap((phase) => phase.paths.map((entry) => entry.path))
        .filter((path) => path.startsWith("doc/spec/")),
    ),
  ].sort();
  return {
    report: {
      id: "citations",
      status: misses.length > 0 ? "miss" : "pass",
      checked,
      subject: `${String(document.facts.length)} cited facts`,
      misses,
      ...(runtime.pathCaps === undefined
        ? {}
        : { detail: runtime.pathCaps().join("; ") || "the path walk is uncapped" }),
    },
    proposals,
  };
};

/** The versions check (AC-F5-2): the injected resolver resolves every cited version. */
const versionCheck = (
  runtime: PreflightRuntime,
  document: ContractDocument,
): PreflightCheckReport => {
  const misses: PreflightMiss[] = [];
  let checked = 0;
  for (const [index, fact] of document.facts.entries()) {
    if (fact.check.kind !== "version") continue;
    for (const [targetIndex, target] of factTargets(fact).entries()) {
      checked += 1;
      if (runtime.versionResolves(target)) continue;
      misses.push(
        miss({
          category: "version",
          check: "versions",
          field:
            typeof fact.check.target === "string"
              ? `facts[${String(index)}].check.target`
              : `facts[${String(index)}].check.target[${String(targetIndex)}]`,
          subject: target,
          detail: `the cited version ${target} does not resolve`,
        }),
      );
    }
  }
  return {
    id: "versions",
    status: misses.length > 0 ? "miss" : "pass",
    checked,
    subject: `${String(document.facts.filter((fact) => fact.check.kind === "version").length)} cited versions`,
    misses,
  };
};

/** The commands check (AC-F5-3): one run per cited command, under the policy. */
const commandCheck = async (
  runtime: PreflightRuntime,
  document: ContractDocument,
  maxConcurrentCommands: number,
): Promise<{
  readonly report: PreflightCheckReport;
  readonly records: readonly CommandReviewerRecord[];
}> => {
  const cited = citedCommands(document);
  const runs: (PreflightCommandRun | undefined)[] = cited.map(() => undefined);
  let next = 0;
  let rejected = false;
  const worker = async (): Promise<void> => {
    while (!rejected && next < cited.length) {
      const index = next;
      next += 1;
      const current = cited[index];
      if (current === undefined) return;
      const startedAt = clockNow(runtime);
      try {
        const run = await runtime.runCommand(current);
        const durationMs = elapsedSince(runtime, startedAt);
        runs[index] = { ...run, record: { ...run.record, durationMs } };
      } catch (error) {
        // A rejected runner stops every worker from pulling further citations
        // and propagates the rejection unchanged.
        rejected = true;
        throw error;
      }
    }
  };
  const workerCount = Math.min(maxConcurrentCommands, cited.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const misses: PreflightMiss[] = [];
  const records: CommandReviewerRecord[] = [];
  let checked = 0;
  for (const [index, current] of cited.entries()) {
    const run = runs[index];
    if (run === undefined) continue;
    checked += 1;
    records.push(run.record);
    if (run.denial !== undefined) {
      misses.push(
        miss({
          category: "command",
          check: "commands",
          field: current.field,
          subject: current.argv.join(" "),
          detail: run.denial.detail,
          decisionId: run.denial.decisionId,
        }),
      );
      continue;
    }
    if (!run.ran) {
      misses.push(
        miss({
          category: "command",
          check: "commands",
          field: current.field,
          subject: current.argv.join(" "),
          detail: "the cited command did not run",
        }),
      );
      continue;
    }
    const expected = expectedExitOf(document, current);
    const observed = run.exitCode ?? 0;
    if (observed !== expected) {
      misses.push(
        miss({
          category: "command",
          check: "commands",
          field: current.field,
          subject: current.argv.join(" "),
          detail: `the cited command exited ${String(observed)}; the contract expects ${String(expected)}`,
        }),
      );
    }
  }
  return {
    report: {
      id: "commands",
      status: misses.length > 0 ? "miss" : "pass",
      checked,
      subject: `${String(checked)} cited commands`,
      misses,
    },
    records,
  };
};

/**
 * The exit a cited command declares.
 *
 * One command is defined once (compact rule 3), so the definition's own
 * `expect.exit` governs every citation of it; an inline obligation vector
 * carries its own. A vector that declares no expectation is a gate that must
 * pass, which is exit 0.
 */
const expectedExitOf = (document: ContractDocument, cited: CitedCommand): number => {
  const joined = cited.argv.join(" ");
  const definition = (document.work.commands ?? []).find(
    (candidate) => candidate.spec.argv.join(" ") === joined,
  );
  if (definition?.spec.expect !== undefined) return definition.spec.expect.exit;
  for (const obligation of document.proofs.obligations) {
    const command = obligation.command;
    if (command === undefined || command.kind !== "spec") continue;
    if (command.spec.argv.join(" ") !== joined) continue;
    return command.spec.expect?.exit ?? 0;
  }
  return 0;
};

/** The literals check (AC-F5-4): every changed literal, across the four surfaces. */
const literalCheck = (input: {
  readonly literals: readonly string[];
  readonly runtime: PreflightRuntime;
}): {
  readonly report: PreflightCheckReport;
  readonly occurrences: readonly PreflightLiteralOccurrence[];
} => {
  const all: PreflightLiteralOccurrence[] = [];
  let filesRead = 0;
  let truncated = false;
  let skippedOversized = 0;
  const unreadable = new Set<string>();
  for (const literal of input.literals) {
    const search = input.runtime.searchLiteral(literal);
    filesRead += search.filesRead;
    truncated = truncated || search.truncated;
    skippedOversized += search.skippedOversized;
    for (const path of search.unreadable) unreadable.add(path);
    for (const occurrence of search.occurrences) {
      all.push({ literal, path: occurrence.path, surface: occurrence.surface });
    }
  }
  // N-10: the reported occurrence list is bounded and the truncation is named.
  const occurrences = all.slice(0, MAX_PREFLIGHT_LITERAL_OCCURRENCES);
  const omittedOccurrences = all.length - occurrences.length;
  // F-33: the caps and the read errors are disclosed beside the result, never
  // silent.
  const disclosure = [
    `${String(all.length)} occurrences found, ${String(occurrences.length)} reported with their path and surface`,
    ...(omittedOccurrences === 0
      ? []
      : [
          `the ${String(MAX_PREFLIGHT_LITERAL_OCCURRENCES)}-occurrence cap omitted ${String(omittedOccurrences)}`,
        ]),
    `${String(filesRead)} files read`,
    ...(input.runtime.literalCaps?.() ?? []),
    ...(truncated ? ["the 5,000-file cap truncated the walk"] : []),
    ...(skippedOversized === 0 ? [] : [`${String(skippedOversized)} files skipped over 256 KiB`]),
    ...(unreadable.size === 0 ? [] : [`${String(unreadable.size)} unreadable files`]),
  ].join("; ");
  return {
    report: {
      id: "literals",
      status: "pass",
      checked: input.literals.length,
      subject: `${String(input.literals.length)} changed literals across four surfaces`,
      misses: [],
      detail: disclosure,
    },
    occurrences,
  };
};

/** The gates check (AC-F5-5): every named gate exists in the CI configuration. */
const gateCheck = (runtime: PreflightRuntime, document: ContractDocument): PreflightCheckReport => {
  const misses: PreflightMiss[] = [];
  const named: { readonly name: string; readonly field: string; readonly id: string }[] = [];
  const collect = (
    slots: readonly ContractCommandSlot[],
    field: string,
    identifier: string,
  ): void => {
    for (const [index, slot] of slots.entries()) {
      if (slot.kind !== "gate") continue;
      named.push({ name: slot.name, field: `${field}[${String(index)}]`, id: identifier });
    }
  };
  for (const [phaseIndex, phase] of document.work.phases.entries()) {
    collect(phase.verify, `work.phases[${String(phaseIndex)}].verify`, phase.id);
    for (const [stepIndex, step] of phase.steps.entries()) {
      collect(
        step.verify,
        `work.phases[${String(phaseIndex)}].steps[${String(stepIndex)}].verify`,
        step.id,
      );
    }
  }
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    if (obligation.command === undefined) continue;
    collect([obligation.command], `proofs.obligations[${String(index)}].command`, obligation.id);
  }
  for (const entry of named) {
    if (runtime.gateNames.includes(entry.name)) continue;
    misses.push(
      miss({
        category: "gate",
        check: "gates",
        field: entry.field,
        subject: entry.name,
        detail: `the named gate ${entry.name} exists nowhere in the CI configuration`,
      }),
    );
  }
  return {
    id: "gates",
    status: misses.length > 0 ? "miss" : "pass",
    checked: named.length,
    subject: `${String(named.length)} named gates`,
    misses,
  };
};

/** The obligations check (AC-F5-6): every criterion has at least one proof. */
const obligationCheck = (document: ContractDocument): PreflightCheckReport => {
  const misses: PreflightMiss[] = [];
  for (const [index, obligation] of document.proofs.obligations.entries()) {
    for (const issue of obligationGuardIssues(obligation, `proofs.obligations[${String(index)}]`)) {
      misses.push(
        miss({
          category: "coverage",
          check: "obligations",
          field: issue.field,
          subject: obligation.id,
          detail: issue.detail,
        }),
      );
    }
  }
  for (const [index, criterion] of document.criteria.entries()) {
    const pinned = document.proofs.obligations.some(
      (obligation) => obligation.criterion === criterion.id,
    );
    if (pinned) continue;
    misses.push(
      miss({
        category: "coverage",
        check: "obligations",
        field: `criteria[${String(index)}]`,
        subject: criterion.id,
        detail: `the criterion ${criterion.id} has no proofs entry`,
      }),
    );
  }
  return {
    id: "obligations",
    status: misses.length > 0 ? "miss" : "pass",
    checked: document.criteria.length,
    subject: `${String(document.criteria.length)} criteria`,
    misses,
  };
};

/** The impact check (GH-544 DEC-04): declared source paths vs undeclared pins. */
const impactCheck = (
  input: ReturnType<typeof impactInputOf>,
  impact: ImpactFacts | undefined,
): PreflightCheckReport => {
  if (impact === undefined) {
    return {
      id: "impact",
      status: "skipped",
      checked: 0,
      subject: "no impact facts",
      misses: [],
      detail: "no impact facts were supplied, so the impact check was skipped",
    };
  }
  let lookedUp = false;
  const observed: ImpactFacts = {
    ...impact,
    referencesOf: (identifiers) => {
      lookedUp = true;
      return impact.referencesOf(identifiers);
    },
  };
  const pins = evaluateImpactPins({ ...input, facts: observed });
  const checked = new Set(input.workPaths.map((entry) => entry.path)).size;
  const misses = pins.map((pin) =>
    miss({
      category: "impact",
      check: "impact",
      field: pin.path,
      subject: pin.path,
      detail: impactPinDetail(pin),
    }),
  );
  const diagnostics = lookedUp ? impact.diagnostics?.() : undefined;
  const detail =
    diagnostics === undefined ? "" : impactBoundsDetail(diagnostics, impact.corpusFileCap);
  return {
    id: "impact",
    status: misses.length > 0 ? "miss" : "pass",
    checked,
    subject: `${String(checked)} declared work paths`,
    misses,
    ...(detail.length > 0 ? { detail } : {}),
  };
};

/**
 * Whether one typed-block check has an obligation.
 *
 * The obligation covers the check when the check's identifier appears in the
 * obligation's establishing text, observable, predicate or test, or when a
 * criterion's statement or a fact's statement names it. That is a declared
 * textual join over typed values, never a model call.
 */
const checkCovered = (document: ContractDocument, check: PreflightTypedBlockCheck): boolean => {
  const haystack = [
    ...document.proofs.obligations.flatMap((obligation) => [
      obligation.establishes,
      obligation.observable,
      obligation.predicate,
      obligation.test ?? "",
    ]),
    ...document.criteria.map((criterion) => criterion.statement),
    ...document.facts.map((fact) => fact.statement),
  ];
  return haystack.some((text) => text.includes(check.id) || text.includes(check.statement));
};

/** The typed-block check (AC-F11-2): every check in the block has an obligation. */
const typedBlockCheck = (
  document: ContractDocument,
  typedBlock: PreflightTypedBlockFacts | undefined,
): PreflightCheckReport => {
  if (typedBlock === undefined || typedBlock.state !== "read") {
    // A missing or malformed block degrades visibly and fails nothing.
    return {
      id: "typed-block",
      status: "skipped",
      checked: 0,
      subject: typedBlock?.state ?? "no typed block",
      misses: [],
      detail:
        typedBlock === undefined
          ? "the ticket carries no typed block to check"
          : typedBlock.state === "absent"
            ? "the ticket carries no typed block to check"
            : typedBlock.state === "unreadable"
              ? "the tracker could not be read, so the typed block is unknown; nothing is assumed absent"
              : `the typed block does not parse (${typedBlock.detail ?? "malformed"})`,
    };
  }
  const misses: PreflightMiss[] = [];
  for (const [index, check] of typedBlock.checks.entries()) {
    if (checkCovered(document, check)) continue;
    misses.push(
      miss({
        category: "typed-block",
        check: "typed-block",
        field: `typedBlock.checks[${String(index)}]`,
        subject: check.id,
        detail: `the typed-block check ${check.id} has no obligation`,
      }),
    );
  }
  return {
    id: "typed-block",
    status: misses.length > 0 ? "miss" : "pass",
    checked: typedBlock.checks.length,
    subject: `${String(typedBlock.checks.length)} typed-block checks`,
    misses,
  };
};

/**
 * Read a ticket's typed block from its comment bodies (F-22, AC-F11-2).
 *
 * The first fenced block tagged `typed-block` or `check` is the carrier: a YAML
 * list of `{ id, statement }` checks, or a mapping with a `checks` list. No
 * block is `absent`; a block that does not parse or carries a malformed check is
 * `malformed` and fails nothing.
 */
export const typedBlockFactsOf = (
  bodies: readonly string[],
  yaml: ContractYamlPort,
): PreflightTypedBlockFacts => {
  for (const body of bodies) {
    const fence = /```(?:typed-block|check)[^\n]*\n([\s\S]*?)```/u.exec(body);
    if (fence === null) continue;
    const parsed = yaml.parse(fence[1] ?? "");
    if (!parsed.ok) {
      return { state: "malformed", checks: [], detail: "the typed block does not parse" };
    }
    const value = parsed.value;
    const list = Array.isArray(value)
      ? value
      : typeof value === "object" &&
          value !== null &&
          Array.isArray((value as { readonly checks?: unknown }).checks)
        ? (value as { readonly checks: readonly unknown[] }).checks
        : undefined;
    if (list === undefined) {
      return { state: "malformed", checks: [], detail: "the typed block carries no checks" };
    }
    const checks: PreflightTypedBlockCheck[] = [];
    for (const entry of list) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        return { state: "malformed", checks: [], detail: "a typed-block check is not a mapping" };
      }
      const record = entry as Record<string, unknown>;
      const id = record.id;
      const statement = record.statement;
      if (typeof id !== "string" || id.length === 0 || typeof statement !== "string") {
        return { state: "malformed", checks: [], detail: "a typed-block check is incomplete" };
      }
      checks.push({ id, statement });
    }
    return { state: "read", checks };
  }
  return { state: "absent", checks: [] };
};

const PREFLIGHT_CHECK_CACHE_VERSION = 1;
const PREFLIGHT_CHECK_CACHE_MAX_ENTRY_BYTES = 65_536;

const utf8ByteLength = (text: string): number => new TextEncoder().encode(text).length;

const isStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string");

const isCachedCommandRecord = (value: unknown): value is CommandReviewerRecord => {
  if (!isRecordValue(value)) return false;
  const { argv, cwd, origin, outcome, exitCode, result, decisionId } = value;
  if (!isStringArray(argv) || typeof cwd !== "string") return false;
  if (typeof origin !== "string" || !CONTRACT_COMMAND_ORIGINS.some((entry) => entry === origin)) {
    return false;
  }
  if (typeof outcome !== "string" || !COMMAND_RUN_OUTCOMES.some((entry) => entry === outcome)) {
    return false;
  }
  if (exitCode !== undefined && (typeof exitCode !== "number" || !Number.isInteger(exitCode))) {
    return false;
  }
  return typeof result === "string" && typeof decisionId === "string";
};

const isCachedLiteralOccurrence = (value: unknown): value is PreflightLiteralOccurrence => {
  if (!isRecordValue(value)) return false;
  return (
    typeof value.literal === "string" &&
    typeof value.path === "string" &&
    typeof value.surface === "string" &&
    PREFLIGHT_LITERAL_SURFACES.some((surface) => surface === value.surface)
  );
};

type CachedCheckResult = {
  readonly report: PreflightCheckReport;
  readonly docProposals?: readonly string[];
  readonly commands?: readonly CommandReviewerRecord[];
  readonly literals?: readonly PreflightLiteralOccurrence[];
};

const parseCachedCheck = (
  raw: string | undefined,
  checkId: PreflightCheckId,
): CachedCheckResult | undefined => {
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  if (utf8ByteLength(raw) > PREFLIGHT_CHECK_CACHE_MAX_ENTRY_BYTES) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecordValue(value)) return undefined;
  if (value.version !== PREFLIGHT_CHECK_CACHE_VERSION || value.checkId !== checkId) {
    return undefined;
  }
  const result = value.result;
  if (!isRecordValue(result)) return undefined;
  const rawReport = result.report;
  if (!isRecordValue(rawReport)) return undefined;
  if (rawReport.id !== checkId || rawReport.status !== "pass") return undefined;
  const checked = rawReport.checked;
  if (typeof checked !== "number" || !Number.isInteger(checked) || checked < 0) return undefined;
  const subject = rawReport.subject;
  if (typeof subject !== "string") return undefined;
  if (!Array.isArray(rawReport.misses) || rawReport.misses.length > 0) return undefined;
  const detail = rawReport.detail;
  if (detail !== undefined && typeof detail !== "string") return undefined;
  const report: PreflightCheckReport = {
    id: checkId,
    status: "pass",
    checked,
    subject,
    misses: [],
    ...(detail === undefined ? {} : { detail }),
  };
  if (checkId === "citations") {
    if (!isStringArray(result.docProposals)) return undefined;
    return { report, docProposals: result.docProposals };
  }
  if (checkId === "commands") {
    const commands = result.commands;
    if (!Array.isArray(commands) || !commands.every(isCachedCommandRecord)) return undefined;
    return { report, commands: commands.map((record) => ({ ...record, durationMs: 0 })) };
  }
  if (checkId === "literals") {
    const literals = result.literals;
    if (!Array.isArray(literals) || !literals.every(isCachedLiteralOccurrence)) return undefined;
    return { report, literals };
  }
  return { report };
};

const serializeCachedCheck = (
  checkId: PreflightCheckId,
  result: CachedCheckResult,
): string | undefined => {
  const report = {
    id: result.report.id,
    status: "pass" as const,
    checked: result.report.checked,
    subject: result.report.subject,
    misses: [] as readonly PreflightMiss[],
    ...(result.report.detail === undefined ? {} : { detail: result.report.detail }),
  };
  const commands =
    result.commands === undefined
      ? undefined
      : result.commands.map((record) => ({
          argv: record.argv,
          cwd: record.cwd,
          origin: record.origin,
          outcome: record.outcome,
          ...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
          result: record.result,
          decisionId: record.decisionId,
        }));
  const serialized = JSON.stringify({
    version: PREFLIGHT_CHECK_CACHE_VERSION,
    checkId,
    result: {
      report,
      ...(result.docProposals === undefined ? {} : { docProposals: result.docProposals }),
      ...(commands === undefined ? {} : { commands }),
      ...(result.literals === undefined ? {} : { literals: result.literals }),
    },
  });
  return utf8ByteLength(serialized) > PREFLIGHT_CHECK_CACHE_MAX_ENTRY_BYTES
    ? undefined
    : serialized;
};

const readCachedCheck = (
  runtime: PreflightRuntime,
  key: string,
  checkId: PreflightCheckId,
): CachedCheckResult | undefined => {
  const cache = runtime.checkCache;
  if (cache === undefined) return undefined;
  let raw: string | undefined;
  try {
    raw = cache.get(key);
  } catch {
    return undefined;
  }
  return parseCachedCheck(raw, checkId);
};

const writeCachedCheck = (
  runtime: PreflightRuntime,
  key: string,
  checkId: PreflightCheckId,
  result: CachedCheckResult,
): void => {
  const cache = runtime.checkCache;
  if (cache === undefined) return;
  const serialized = serializeCachedCheck(checkId, result);
  if (serialized === undefined) return;
  try {
    cache.put(key, serialized);
  } catch {
    // A cache failure is non-gating: the check result stands on its own.
  }
};

const uniqueSortedStrings = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort((left, right) => left.localeCompare(right, "en"));

const citationsProjection = (runtime: PreflightRuntime, document: ContractDocument): unknown => ({
  readFacts: document.facts
    .filter((fact) => fact.check.kind === "read")
    .map((fact) => ({ id: fact.id, target: fact.check.target })),
  factCount: document.facts.length,
  docPaths: uniqueSortedStrings(
    document.work.phases
      .flatMap((phase) => phase.paths.map((entry) => entry.path))
      .filter((path) => path.startsWith("doc/spec/")),
  ),
  pathCaps: runtime.pathCaps?.() ?? null,
});

const versionsProjection = (document: ContractDocument): unknown => ({
  versions: document.facts
    .filter((fact) => fact.check.kind === "version")
    .map((fact) => ({ id: fact.id, target: fact.check.target })),
});

const commandsProjection = (runtime: PreflightRuntime, document: ContractDocument): unknown => ({
  commands: citedCommands(document).map((cited) => ({
    argv: cited.argv,
    cwd: cited.cwd,
    origin: cited.origin,
    field: cited.field,
    identifier: cited.identifier,
    expectedExit: expectedExitOf(document, cited),
    timeoutMs: cited.timeoutMs ?? null,
  })),
  maxConcurrentCommands: runtime.maxConcurrentCommands ?? DEFAULT_MAX_CONCURRENT_COMMANDS,
  gateNames: runtime.gateNames,
});

/** The literal-search scope policy the production walk applies (DEC-08). */
const DEFAULT_LITERAL_SEARCH_POLICY = {
  version: 1,
  roots: [
    { root: "packages", surface: "repository" },
    { root: "scripts", surface: "repository" },
    { root: "tools", surface: "repository" },
    { root: "tests", surface: "tests" },
    { root: ".github", surface: "ci" },
    { root: "doc", surface: "documentation" },
  ],
  exclusions: ["<changeFolder>/**", ".local/**"],
} as const;

const literalsProjection = (runtime: PreflightRuntime, document: ContractDocument): unknown => ({
  declaredPaths: document.work.phases.flatMap((phase) => [
    ...phase.paths.map((entry) => entry.path),
    ...phase.steps.flatMap((step) => (step.paths ?? []).map((entry) => entry.path)),
  ]),
  literalSearchPolicy: runtime.literalSearchPolicy?.() ?? DEFAULT_LITERAL_SEARCH_POLICY,
});

const gatesProjection = (runtime: PreflightRuntime, document: ContractDocument): unknown => ({
  phases: document.work.phases.map((phase) => ({
    id: phase.id,
    gates: phase.verify.flatMap((slot) => (slot.kind === "gate" ? [slot.name] : [])),
    steps: phase.steps.map((step) => ({
      id: step.id,
      gates: step.verify.flatMap((slot) => (slot.kind === "gate" ? [slot.name] : [])),
    })),
  })),
  obligations: document.proofs.obligations.map((obligation) => ({
    id: obligation.id,
    gate: obligation.command?.kind === "gate" ? obligation.command.name : null,
  })),
  gateNames: runtime.gateNames,
});

const obligationsProjection = (document: ContractDocument): unknown => ({
  criteria: document.criteria,
  proofs: document.proofs,
});

const impactProjection = (
  runtime: PreflightRuntime,
  input: ReturnType<typeof impactInputOf>,
): unknown => ({
  input,
  hasFacts: runtime.impact !== undefined,
  corpusFileCap: runtime.impact?.corpusFileCap ?? null,
});

const commandTouchesChangeFolder = (
  document: ContractDocument,
  read: { readonly folder: string; readonly file: string },
): boolean => {
  const normalizedFolder = read.folder.replace(/\\/gu, "/").replace(/\/+$/u, "");
  const folderName =
    normalizedFolder
      .split("/")
      .filter((segment) => segment.length > 0)
      .at(-1) ?? "";
  const fileBase = read.file.replace(/\\/gu, "/").split("/").at(-1) ?? "";
  const needles = [normalizedFolder, folderName, fileBase].filter((needle) => needle.length > 0);
  if (needles.length === 0) return false;
  const tokens = citedCommands(document).flatMap((cited) => [cited.cwd, ...cited.argv]);
  return tokens.some((token) => needles.some((needle) => token.includes(needle)));
};

/**
 * Run the ordered checks over one stored contract.
 *
 * The run reads the file once, parses it with the pinned parser, checks the byte
 * cap first, and then reports every check in the declared order. It stops
 * reporting work only where a fact cannot be checked: a contract that does not
 * parse is a miss on the citations check's own subject, and every later check is
 * `skipped`.
 */
export const runPreflight = async (
  runtime: PreflightRuntime,
  changeRef: string,
): Promise<PreflightOutcome> => {
  const read = runtime.read(changeRef);
  if (!read.ok) return readRefusal(read);

  const maxConcurrentCommands = configuredMaxConcurrentCommands(runtime);
  if (maxConcurrentCommands === undefined) {
    return invalidConfigRefusal(runtime, changeRef, read.file);
  }

  const milestoneExpectation =
    typeof runtime.milestone === "function"
      ? await runtime.milestone(changeRef)
      : runtime.milestone;
  // N-14: a provider that answers `undefined` means the milestone source could
  // not be read. No rule is applied, and the run discloses that it was not.
  const milestoneUnreadable = runtime.milestone !== undefined && milestoneExpectation === undefined;

  const skipped = (id: PreflightCheckId, detail: string): PreflightCheckReport => ({
    id,
    status: "skipped",
    checked: 0,
    subject: "",
    misses: [],
    detail,
    durationMs: 0,
  });

  const budget = checkContractBytes(read.bytes);
  const parsed =
    budget === undefined
      ? runtime.yaml.parse(read.bytes)
      : ({ ok: false, reason: "parse" } as const);
  const document =
    parsed.ok && budget === undefined
      ? parseContractValue(parsed.value, {
          ...(milestoneExpectation === undefined ? {} : { milestone: milestoneExpectation }),
        })
      : undefined;

  const acceptanceInput =
    budget === undefined && document !== undefined && document.ok
      ? acceptancePhaseOrderInputOf(document.document)
      : undefined;
  const acceptanceViolation =
    acceptanceInput === undefined
      ? undefined
      : (acceptancePhaseOrderViolation(acceptanceInput) ??
        acceptanceTestPathViolation(acceptanceInput));
  if (
    budget !== undefined ||
    document === undefined ||
    !document.ok ||
    acceptanceViolation !== undefined
  ) {
    const failure =
      acceptanceViolation !== undefined
        ? {
            code: "change.schema.invalid",
            field: acceptanceViolation.field,
            detail: acceptanceViolation.detail,
          }
        : budget !== undefined
          ? { code: budget.code, field: budget.field, detail: budget.detail }
          : document !== undefined && !document.ok
            ? {
                code: document.failures[0]?.code ?? "change.schema.invalid",
                field: document.failures[0]?.field ?? "<document>",
                detail: document.failures[0]?.detail ?? "the contract does not parse",
              }
            : {
                code: "change.schema.invalid",
                field: "<document>",
                detail: `the contract does not parse as YAML 1.2 (the cap is ${String(CONTRACT_MAX_BYTES)} bytes)`,
              };
    const missEntry = miss({
      category: "fact",
      check: "citations",
      field: failure.field,
      subject: read.file,
      detail: failure.detail,
    });
    const report: PreflightReport = {
      changeRef,
      file: read.file,
      verdict: "fail",
      checks: [
        {
          id: "citations",
          status: "miss",
          checked: 1,
          subject: read.file,
          misses: [missEntry],
          durationMs: 0,
        },
        ...PREFLIGHT_CHECK_IDS.slice(1).map((id) =>
          skipped(id, "the contract does not parse, so nothing after the citations check ran"),
        ),
      ],
      misses: [missEntry],
      finding: missEntry.finding,
      commands: [],
      commandCounts: { ran: 0, failed: 0, refused: 0 },
      literals: [],
      ...(milestoneUnreadable ? { disclosures: [MILESTONE_UNREADABLE_DISCLOSURE] } : {}),
      docProposals: [],
      tree: { worktree: runtime.worktreeRoot },
      counts: { checked: 1, misses: 1, byCategory: { fact: 1 } },
    };
    return {
      ok: false,
      code: failure.code,
      field: failure.field,
      detail: failure.detail,
      finding: missEntry.finding,
      ...(failure.code === "change.schema.invalid"
        ? { remediationHint: changeFolderRecoveryGuidance(read.folder) }
        : {}),
      writtenBytes: 0,
      report,
    };
  }

  const parsedDocument = document.document;
  const impactInput = impactInputOf(parsedDocument);
  const cacheEnabled = runtime.checkCache !== undefined;
  const fingerprintFor = async (checkId: PreflightCheckId): Promise<string | undefined> => {
    if (!cacheEnabled) return undefined;
    try {
      const base =
        typeof runtime.inputFingerprint === "function"
          ? await runtime.inputFingerprint(changeRef, checkId)
          : (runtime.inputFingerprint ?? "");
      return `${base}|milestone:${JSON.stringify(milestoneExpectation ?? null)}`;
    } catch {
      return undefined;
    }
  };
  type CheckExecution = {
    readonly report: PreflightCheckReport;
    readonly docProposals?: readonly string[];
    readonly commands?: readonly CommandReviewerRecord[];
    readonly literals?: readonly PreflightLiteralOccurrence[];
  };
  const executeCheck = async (input: {
    readonly id: PreflightCheckId;
    readonly cacheable: boolean;
    readonly projection?: () => unknown;
    readonly run: () => Promise<CheckExecution> | CheckExecution;
  }): Promise<CheckExecution> => {
    let key: string | undefined;
    if (cacheEnabled && input.cacheable && input.projection !== undefined) {
      try {
        const fingerprint = await fingerprintFor(input.id);
        if (fingerprint !== undefined) {
          key = sha256Hex(
            JSON.stringify({
              version: PREFLIGHT_CHECK_CACHE_VERSION,
              checkId: input.id,
              projection: input.projection(),
              fingerprint,
            }),
          );
        }
      } catch {
        key = undefined;
      }
      if (key !== undefined) {
        const cached = readCachedCheck(runtime, key, input.id);
        if (cached !== undefined) {
          return {
            report: { ...cached.report, durationMs: 0, disposition: "reused" },
            ...(cached.docProposals === undefined ? {} : { docProposals: cached.docProposals }),
            ...(cached.commands === undefined ? {} : { commands: cached.commands }),
            ...(cached.literals === undefined ? {} : { literals: cached.literals }),
          };
        }
      }
    }
    const startedAt = clockNow(runtime);
    const fresh = await input.run();
    const durationMs = elapsedSince(runtime, startedAt);
    const report: PreflightCheckReport = { ...fresh.report, durationMs, disposition: "re-run" };
    if (key !== undefined && fresh.report.status === "pass") {
      writeCachedCheck(runtime, key, input.id, fresh);
    }
    return { ...fresh, report };
  };

  const citations = await executeCheck({
    id: "citations",
    cacheable: true,
    projection: () => citationsProjection(runtime, parsedDocument),
    run: () => {
      const check = citationCheck(runtime, parsedDocument);
      return { report: check.report, docProposals: check.proposals };
    },
  });
  const versions = await executeCheck({
    id: "versions",
    cacheable: true,
    projection: () => versionsProjection(parsedDocument),
    run: () => ({ report: versionCheck(runtime, parsedDocument) }),
  });
  const commands = await executeCheck({
    id: "commands",
    cacheable: !commandTouchesChangeFolder(parsedDocument, read),
    projection: () => commandsProjection(runtime, parsedDocument),
    run: async () => {
      const check = await commandCheck(runtime, parsedDocument, maxConcurrentCommands);
      return { report: check.report, commands: check.records };
    },
  });
  const literals = await executeCheck({
    id: "literals",
    cacheable: true,
    projection: () => literalsProjection(runtime, parsedDocument),
    run: async () => {
      const literalSet = await runtime.literals(changeRef);
      const check = literalCheck({ literals: literalSet, runtime });
      return { report: check.report, literals: check.occurrences };
    },
  });
  const gates = await executeCheck({
    id: "gates",
    cacheable: true,
    projection: () => gatesProjection(runtime, parsedDocument),
    run: () => ({ report: gateCheck(runtime, parsedDocument) }),
  });
  const obligations = await executeCheck({
    id: "obligations",
    cacheable: true,
    projection: () => obligationsProjection(parsedDocument),
    run: () => ({ report: obligationCheck(parsedDocument) }),
  });
  const impact = await executeCheck({
    id: "impact",
    cacheable: true,
    projection: () => impactProjection(runtime, impactInput),
    run: () => ({ report: impactCheck(impactInput, runtime.impact) }),
  });
  const typedBlock = await executeCheck({
    id: "typed-block",
    cacheable: false,
    run: async () => {
      const typedBlockFacts =
        typeof runtime.typedBlock === "function"
          ? await runtime.typedBlock(changeRef)
          : runtime.typedBlock;
      return { report: typedBlockCheck(parsedDocument, typedBlockFacts) };
    },
  });

  const rawChecks: readonly PreflightCheckReport[] = [
    citations.report,
    versions.report,
    commands.report,
    literals.report,
    gates.report,
    obligations.report,
    impact.report,
    typedBlock.report,
  ];
  const checks: readonly PreflightCheckReport[] = rawChecks;
  const misses = checks.flatMap((check) => check.misses);
  const byCategory: Record<string, number> = {};
  for (const entry of misses) byCategory[entry.category] = (byCategory[entry.category] ?? 0) + 1;
  const bundle = commandReviewerBundle(commands.commands ?? []);
  const headSha = runtime.headSha === undefined ? undefined : await runtime.headSha();

  const report: PreflightReport = {
    changeRef,
    file: read.file,
    verdict: misses.length === 0 ? "pass" : "fail",
    checks,
    misses,
    ...(misses[0] === undefined ? {} : { finding: misses[0].finding }),
    commands: bundle.commands,
    commandCounts: { ran: bundle.ran, failed: bundle.failed, refused: bundle.refused },
    literals: literals.literals ?? [],
    ...(milestoneUnreadable ? { disclosures: [MILESTONE_UNREADABLE_DISCLOSURE] } : {}),
    docProposals: citations.docProposals ?? [],
    tree: {
      worktree: runtime.worktreeRoot,
      ...(headSha === undefined ? {} : { headSha }),
    },
    counts: {
      checked: checks.reduce((sum, check) => sum + check.checked, 0),
      misses: misses.length,
      byCategory,
    },
  };

  const first = misses[0];
  if (first === undefined) return { ok: true, report };
  return {
    ok: false,
    code: first.code,
    field: first.field,
    detail: `${read.file}: the ${first.check} check raised ${first.code} at ${first.field}: ${first.detail}`,
    finding: first.finding,
    writtenBytes: 0,
    report,
  };
};
