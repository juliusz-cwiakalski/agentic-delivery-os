/**
 * The obligation run's pure decision (GH-438 PH-04; AC-02, AC-03, AC-09).
 *
 * The domain resolves the selected obligations and their cited commands from the
 * stored contract, materializes the leg tree through the injected tree port,
 * runs every command through the delivered command policy, classifies the
 * output into the closed status/red-kind vocabulary, records one vault evidence
 * body and appends one `gate.run` capsule event per obligation. It reads no
 * filesystem, no environment and no process: the contract, the tree port, the
 * git facts, the policy runner, the evidence sink, the capsule sink, the clock
 * and the environment fingerprint all arrive as values.
 */
import {
  type CapsuleProducerRequest,
  type ContractCommandSpec,
  type ContractDocument,
  type ContractProofObligation,
  OBLIGATION_RUN_EVIDENCE_KIND,
  OBLIGATION_RUN_SCHEMA_ID,
  OBLIGATION_RUN_SCOPES,
  type ObligationAttemptRecord,
  type ObligationCapsulePort,
  type ObligationCounts,
  type ObligationEnvironmentFacts,
  type ObligationEvidencePort,
  type ObligationGateRunPayload,
  type ObligationGitPort,
  type ObligationPolicyPort,
  type ObligationRedKind,
  type ObligationRunCurrentFacts,
  type ObligationRunLeg,
  type ObligationRunRecord,
  type ObligationRunScope,
  type ObligationRunStaleness,
  type ObligationRunStalenessRecord,
  type ObligationRunTreePort,
  type ObligationStatus,
} from "#contracts";
import { deriveCapsuleEventKey } from "./capsule.js";
import { evidenceEnvironmentFingerprint } from "./evidence-vault.js";
import { classifyObligationRun, type ObligationAttemptResult } from "./obligation-status.js";
import { sha256Hex } from "./sha256.js";

/** One run refusal: a code and a detail naming the failing input. */
export type ObligationRunRefusal = {
  readonly ok: false;
  readonly code: string;
  readonly detail: string;
};

/** One resolved obligation and the command it runs. */
export type ResolvedRunObligation = {
  readonly obligation: ContractProofObligation;
  readonly command: ContractCommandSpec;
  readonly testFile?: string;
  readonly acceptance: boolean;
  readonly obligationDigest: string;
  readonly watchlistDigest: string;
};

/** The selection outcome: resolved obligations or one refusal. */
export type ResolvedRunSelection =
  | { readonly ok: true; readonly obligations: readonly ResolvedRunObligation[] }
  | ObligationRunRefusal;

/** The facts a run is decided over; every value is injected. */
export type ObligationRunInput = {
  readonly contract: ContractDocument;
  readonly leg: Exclude<ObligationRunLeg, "mutant">;
  readonly scope?: ObligationRunScope;
  readonly obligationId?: string;
  readonly attempts?: number;
  readonly baseRef: string;
  readonly allowlist: readonly (readonly string[])[];
  readonly git: ObligationGitPort;
  readonly tree: ObligationRunTreePort;
  readonly policy: ObligationPolicyPort;
  readonly evidence: ObligationEvidencePort;
  readonly capsule: ObligationCapsulePort;
  readonly environmentFingerprint?: string;
  readonly environmentFacts?: ObligationEnvironmentFacts;
  readonly toolVersion: string;
  readonly runId: string;
  readonly nowMs: () => number;
  readonly nowIso: () => string;
};

/** What one leg run produced: the records and their gate.run event keys. */
export type ObligationRunOutcome =
  | {
      readonly ok: true;
      readonly records: readonly ObligationRunRecord[];
      readonly payloads: readonly ObligationGateRunPayload[];
      readonly eventKeys: readonly string[];
    }
  | ObligationRunRefusal;

const refusal = (code: string, detail: string): ObligationRunRefusal => ({
  ok: false,
  code,
  detail,
});

/** The pure environment fingerprint over injected platform and toolchain facts. */
export const obligationEnvironmentFingerprint = (facts: ObligationEnvironmentFacts): string =>
  evidenceEnvironmentFingerprint(facts);

/** Canonical JSON with sorted object keys, shared by the digest helpers. */
const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
};

/** The digest of one obligation's declared record. */
export const obligationDigestOf = (obligation: ContractProofObligation): string =>
  sha256Hex(canonicalJson(obligation));

/** The digest of an obligation's watchlist paths. */
export const obligationWatchlistDigest = (paths: readonly string[]): string =>
  sha256Hex([...new Set(paths)].sort().join("\n"));

/** Resolve the test path an obligation's test reference names, when one exists. */
export const resolveObligationTestPath = (
  document: ContractDocument,
  obligation: ContractProofObligation,
): string | undefined => {
  const reference = obligation.test;
  if (reference === undefined || reference.length === 0) return undefined;
  const declared = document.proofs.tests.find(
    (entry) => entry.id === reference || entry.path === reference,
  );
  if (declared !== undefined) return declared.path;
  return reference.includes("/") || reference.includes(".test.") ? reference : undefined;
};

/** Resolve a command slot to one executable specification, or undefined. */
const resolveCommandSlot = (
  document: ContractDocument,
  obligation: ContractProofObligation,
): ContractCommandSpec | undefined => {
  const slot = obligation.command;
  if (slot === undefined) return undefined;
  if (slot.kind === "spec") return slot.spec;
  if (slot.kind === "cite") {
    return document.work.commands?.find((entry) => entry.name === slot.name)?.spec;
  }
  return undefined;
};

/** The proof shapes that can resolve to a runnable command under the policy. */
const ACCEPTED_PROOF_SHAPES =
  "accepted proof shapes are a method test obligation citing a declared proofs.tests path or id, or a method command obligation citing an inline command spec or named work command";

/** Resolve the one command an obligation cites under the policy. */
export const resolveObligationRunCommand = (
  document: ContractDocument,
  obligation: ContractProofObligation,
):
  | { readonly ok: true; readonly command: ContractCommandSpec; readonly testFile?: string }
  | ObligationRunRefusal => {
  const slot = obligation.command;
  if (slot?.kind === "gate") {
    return refusal(
      "change.ref.unresolved",
      `the obligation ${obligation.id} cites the repository gate ${slot.name}, which is not a policy vector`,
    );
  }
  const explicit = resolveCommandSlot(document, obligation);
  if (explicit !== undefined) {
    return { ok: true, command: explicit };
  }
  if (slot?.kind === "cite" && obligation.method !== "test") {
    return refusal(
      "change.ref.unresolved",
      `the obligation ${obligation.id} cites the undefined command ${slot.name}; ${ACCEPTED_PROOF_SHAPES}`,
    );
  }
  if (obligation.method === "test") {
    const testFile = resolveObligationTestPath(document, obligation);
    if (testFile === undefined) {
      return refusal(
        "change.ref.unresolved",
        `the obligation ${obligation.id} cites the undefined test ${obligation.test ?? "(absent)"}; ${ACCEPTED_PROOF_SHAPES}`,
      );
    }
    return {
      ok: true,
      testFile,
      command: { argv: ["bun", "test", testFile], cwd: ".", origin: "tool" },
    };
  }
  return refusal(
    "change.ref.unresolved",
    `the obligation ${obligation.id} cites no runnable command under the policy; ${ACCEPTED_PROOF_SHAPES}`,
  );
};

const isAcceptancePath = (path: string): boolean => path.startsWith("tests/acceptance/");

const isAcceptanceObligation = (
  resolved: Extract<ReturnType<typeof resolveObligationRunCommand>, { readonly ok: true }>,
): boolean =>
  (resolved.testFile !== undefined && isAcceptancePath(resolved.testFile)) ||
  resolved.command.argv.some((token) => token.includes("tests/acceptance/"));

/** Whether a string is one of the closed run scopes. */
export const isObligationRunScope = (value: string): value is ObligationRunScope =>
  (OBLIGATION_RUN_SCOPES as readonly string[]).includes(value);

/**
 * Select and resolve the obligations one leg runs.
 *
 * `--id` selects one obligation; `--scope acceptance` selects the acceptance
 * obligations; a candidate leg without a scope selects every requiredForMerge
 * obligation, and a base leg without a scope selects the acceptance obligations.
 */
export const selectObligationRunTargets = (
  document: ContractDocument,
  input: {
    readonly leg: Exclude<ObligationRunLeg, "mutant">;
    readonly scope?: ObligationRunScope;
    readonly obligationId?: string;
  },
): ResolvedRunSelection => {
  let selected: readonly ContractProofObligation[];
  if (input.obligationId !== undefined) {
    const match = document.proofs.obligations.find((entry) => entry.id === input.obligationId);
    if (match === undefined) {
      return refusal(
        "change.ref.unresolved",
        `the stored contract declares no obligation ${input.obligationId}`,
      );
    }
    selected = [match];
  } else {
    selected = document.proofs.obligations;
  }
  const resolved: ResolvedRunObligation[] = [];
  for (const obligation of selected) {
    if (input.obligationId === undefined) {
      if (input.scope === "all") {
        // Every declared obligation runs.
      } else if (input.scope === "acceptance" || input.leg === "base") {
        const command = resolveObligationRunCommand(document, obligation);
        if (!command.ok) continue;
        if (!isAcceptanceObligation(command)) continue;
      } else if (input.leg === "candidate" && !obligation.requiredForMerge) {
        continue;
      }
    }
    const command = resolveObligationRunCommand(document, obligation);
    if (!command.ok) return command;
    const acceptance = isAcceptanceObligation(command);
    if (input.scope === "acceptance" && !acceptance) continue;
    const paths =
      command.testFile === undefined
        ? command.command.argv.filter((token) => token.includes("/"))
        : [command.testFile];
    resolved.push({
      obligation,
      command: command.command,
      ...(command.testFile === undefined ? {} : { testFile: command.testFile }),
      acceptance,
      obligationDigest: obligationDigestOf(obligation),
      watchlistDigest: obligationWatchlistDigest(paths),
    });
  }
  if (resolved.length === 0) {
    return refusal(
      "change.ref.unresolved",
      `no obligation matches leg ${input.leg}${input.scope === undefined ? "" : ` scope ${input.scope}`}${input.obligationId === undefined ? "" : ` id ${input.obligationId}`}`,
    );
  }
  return { ok: true, obligations: resolved };
};

const ZERO_COUNTS: ObligationCounts = {
  selected: 0,
  executed: 0,
  passed: 0,
  failed: 0,
  skipped: 0,
};

const ANSI_ESCAPE = String.fromCharCode(27);
const ANSI_SGR = new RegExp(`${ANSI_ESCAPE}\\[[0-9;]*m`, "gu");
const stripAnsi = (text: string): string => text.replace(ANSI_SGR, "");

const countOf = (text: string, label: string): number | undefined => {
  const match = new RegExp(`(?:^|\\s)(\\d+)\\s+${label}\\b`, "iu").exec(text);
  if (match === null) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
};

/** Parse the five counts from bun test output; undefined when no marker exists. */
export const parseObligationCounts = (text: string): ObligationCounts | undefined => {
  const clean = stripAnsi(text);
  const ranMatch = /\bRan\s+(\d+)\s+tests?\b/iu.exec(clean);
  const passed = countOf(clean, "pass");
  const failed = countOf(clean, "fail");
  const skipped = countOf(clean, "skip(?:ped)?");
  const todo = countOf(clean, "todo");
  if (ranMatch === null && passed === undefined && failed === undefined) return undefined;
  const passedCount = passed ?? 0;
  const failedCount = failed ?? 0;
  const skippedCount = (skipped ?? 0) + (todo ?? 0);
  const ran = ranMatch === null ? undefined : Number(ranMatch[1]);
  const selected =
    ran !== undefined && Number.isFinite(ran) ? ran : passedCount + failedCount + skippedCount;
  const executed = passedCount + failedCount;
  return {
    selected,
    executed,
    passed: passedCount,
    failed: failedCount,
    skipped: skippedCount,
  };
};

/** Classify the red kind a text output names before any assertion result. */
export const obligationRedKindOfOutput = (text: string): ObligationRedKind | undefined => {
  const clean = stripAnsi(text);
  if (
    /Export named ['"`]?[^'"`\n]+['"`]? (?:not found|does not exist)|does not provide an export named|not found in module/iu.test(
      clean,
    )
  ) {
    return "missing-symbol";
  }
  if (
    /Cannot find (?:module|package)|Failed to resolve import|ModuleNotFound|ERR_MODULE_NOT_FOUND|Could not resolve/iu.test(
      clean,
    )
  ) {
    return "unresolved-import";
  }
  if (/ENOENT|EACCES|EPERM|permission denied|command not found/iu.test(clean)) {
    return "environment";
  }
  if (
    /Unhandled error between tests|beforeAll|beforeEach|afterAll|afterEach|fixture setup failed/iu.test(
      clean,
    )
  ) {
    return "harness-error";
  }
  return undefined;
};

type AttemptAnalysis = {
  readonly attempt: ObligationAttemptResult;
  readonly record: ObligationAttemptRecord;
  readonly counts: ObligationCounts;
};

const redactFailureText = (text: string): string => {
  const withoutPaths = text
    .replace(/(?:[A-Za-z]:\\|\/)(?:[^\s:'"()[\]{}]+[\\/])*[^\s:'"()[\]{}]+/gu, "<path>")
    .replace(
      /[A-Za-z0-9_-]*(?:token|secret|password|passwd|api[_-]?key|credential|authorization)\s*[:=]\s*[^\s,;'"}\]]+/giu,
      "<redacted>",
    )
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gu, "Bearer <redacted>")
    .replace(
      /\b(?:gh[pousr]_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{16})\b/gu,
      "<redacted>",
    );
  return withoutPaths;
};

const FAILURE_EXCERPT_MAX_CHARS = 1200;

const failureDiagnosticsOf = (
  text: string,
  failed: boolean,
): { readonly failingTest?: string; readonly outputExcerpt?: string } => {
  if (!failed && !/\(fail\)|\bfail(?:ed|ure)?\b/iu.test(text)) return {};
  const clean = stripAnsi(text);
  const lines = clean.split(/\r?\n/u);
  let failureIndex = -1;
  let failingTest: string | undefined;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const bunFail = /\(fail\)\s+(.+?)(?:\s+\[\d+(?:\.\d+)?\s*(?:ms|s)\])?\s*$/u.exec(line);
    if (bunFail?.[1] !== undefined) {
      failureIndex = index;
      failingTest = bunFail[1].trim();
      break;
    }
    const cross = /^\s*(?:✗|×|✖|FAIL)\s+(.+?)\s*$/u.exec(line);
    if (cross?.[1] !== undefined && failureIndex === -1) {
      failureIndex = index;
      failingTest = cross[1].trim();
    }
  }
  if (failureIndex === -1) {
    const errorIndex = lines.findIndex((line) => /^\s*(?:error|Error):/u.test(line));
    if (errorIndex >= 0) failureIndex = errorIndex;
  }
  if (failureIndex === -1) failureIndex = Math.max(0, lines.length - 1);
  const selected = lines.slice(failureIndex);
  const combined = selected.join("\n").trim();
  if (combined.length === 0) return {};
  const redacted = redactFailureText(combined);
  let excerpt = redacted;
  if (excerpt.length > FAILURE_EXCERPT_MAX_CHARS) {
    const headSize = Math.floor(FAILURE_EXCERPT_MAX_CHARS / 2);
    const tailSize = FAILURE_EXCERPT_MAX_CHARS - headSize - 1;
    const head = redacted.slice(0, headSize);
    const tail = redacted.slice(Math.max(headSize, redacted.length - tailSize));
    excerpt = `${head}…${tail}`.slice(0, FAILURE_EXCERPT_MAX_CHARS);
  }
  return {
    ...(failingTest === undefined ? {} : { failingTest: redactFailureText(failingTest).trim() }),
    outputExcerpt: excerpt,
  };
};

const analyseAttempt = (input: {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number | undefined;
  readonly timedOut: boolean;
  readonly outcome: "ran" | "failed";
}): AttemptAnalysis => {
  const text = `${input.stdout}\n${input.stderr}`;
  const parsed = parseObligationCounts(text);
  const failureSignal =
    input.timedOut ||
    input.outcome === "failed" ||
    (input.exitCode !== undefined && input.exitCode !== 0);
  const redKindDetected = input.timedOut ? "environment" : obligationRedKindOfOutput(text);
  if (redKindDetected !== undefined) {
    const base = parsed ?? ZERO_COUNTS;
    const selected = Math.max(base.selected, 1);
    const counts: ObligationCounts = {
      selected,
      executed: selected,
      passed: 0,
      failed: 0,
      skipped: 0,
    };
    const diagnostics = failureDiagnosticsOf(text, true);
    return {
      counts,
      attempt: {
        outcome: "error",
        redKind: redKindDetected,
        ...(input.exitCode === undefined ? {} : { exitCode: input.exitCode }),
      },
      record: {
        outcome: "error",
        redKind: redKindDetected,
        ...(input.exitCode === undefined ? {} : { exitCode: input.exitCode }),
        counts,
        ...diagnostics,
      },
    };
  }
  if (!failureSignal) {
    const counts = parsed ?? { selected: 1, executed: 1, passed: 1, failed: 0, skipped: 0 };
    if (counts.selected === 0 && counts.executed === 0) {
      return {
        counts,
        attempt: { outcome: "skipped" },
        record: { outcome: "skipped", counts },
      };
    }
    return {
      counts,
      attempt: {
        outcome: "passed",
        ...(input.exitCode === undefined ? {} : { exitCode: input.exitCode }),
      },
      record: {
        outcome: "passed",
        ...(input.exitCode === undefined ? {} : { exitCode: input.exitCode }),
        counts,
      },
    };
  }
  const base = parsed ?? { selected: 1, executed: 1, passed: 0, failed: 1, skipped: 0 };
  const executed = Math.max(base.executed, base.failed, 1);
  const selected = Math.max(base.selected, executed);
  const counts: ObligationCounts = {
    selected,
    executed,
    passed: base.passed,
    failed: Math.max(base.failed, 1),
    skipped: base.skipped,
  };
  const diagnostics = failureDiagnosticsOf(text, true);
  return {
    counts,
    attempt: {
      outcome: "failed",
      redKind: "assertion-failure",
      ...(input.exitCode === undefined ? {} : { exitCode: input.exitCode }),
    },
    record: {
      outcome: "failed",
      redKind: "assertion-failure",
      ...(input.exitCode === undefined ? {} : { exitCode: input.exitCode }),
      counts,
      ...diagnostics,
    },
  };
};

/** Build the declared gate.run payload from one recorded run result. */
export const buildObligationGateRunPayload = (
  record: ObligationRunRecord,
  extra: {
    readonly obligationDigest?: string;
    readonly watchlistDigest?: string;
  } = {},
): ObligationGateRunPayload => ({
  subject: record.obligationId,
  leg: record.leg,
  tree: record.tree,
  candidate: record.candidate,
  command: record.command,
  status: record.status,
  counts: record.counts,
  durationMs: record.durationMs,
  environment: record.environmentFingerprint,
  evidence: record.evidence,
  ...(record.redKind === undefined ? {} : { redKind: record.redKind }),
  ...(record.mergeBase === undefined ? {} : { mergeBase: record.mergeBase }),
  ...(extra.obligationDigest === undefined ? {} : { obligationDigest: extra.obligationDigest }),
  ...(extra.watchlistDigest === undefined ? {} : { watchlistDigest: extra.watchlistDigest }),
  origin: record.origin,
  result: record.result,
  decisionId: record.decisionId,
  ...(record.reason === undefined ? {} : { reason: record.reason }),
});

/** The staleness evaluation over one recorded run and its current facts. */
export const evaluateObligationRunStaleness = (input: {
  readonly recorded: ObligationRunStalenessRecord;
  readonly current: ObligationRunCurrentFacts;
  readonly recordedStatus?: ObligationStatus;
}): ObligationRunStaleness => {
  const reasons: string[] = [];
  const { recorded, current } = input;
  if (recorded.leg === "base") {
    if (recorded.mergeBase !== current.mergeBase) reasons.push("the merge base moved");
  } else {
    if (recorded.candidate !== current.candidate) reasons.push("the candidate changed");
    if (recorded.tree !== current.tree) reasons.push("the tree changed");
  }
  if (recorded.environment !== current.environment) reasons.push("the environment changed");
  if (
    recorded.obligationDigest !== undefined &&
    current.obligationDigest !== undefined &&
    recorded.obligationDigest !== current.obligationDigest
  ) {
    reasons.push("the obligation changed");
  }
  if (
    recorded.watchlistDigest !== undefined &&
    current.watchlistDigest !== undefined &&
    recorded.watchlistDigest !== current.watchlistDigest
  ) {
    reasons.push("the watchlist changed");
  }
  const stale = reasons.length > 0;
  return {
    stale,
    status: stale ? "STALE" : (input.recordedStatus ?? "PASS"),
    reasons,
  };
};

/** The gate.run event key for one recorded obligation run. */
export const obligationGateRunEventKey = (input: {
  readonly changeRef: string;
  readonly obligationId: string;
  readonly leg: ObligationRunLeg;
  readonly candidate: string;
  readonly tree: string;
  readonly evidence: string;
}): string =>
  deriveCapsuleEventKey([
    input.changeRef,
    "gate.run",
    input.obligationId,
    input.leg,
    input.candidate,
    input.tree,
    input.evidence,
  ]);

const groupObligations = (
  obligations: readonly ResolvedRunObligation[],
): readonly (readonly ResolvedRunObligation[])[] => {
  const groups: ResolvedRunObligation[][] = [];
  const keys: string[] = [];
  for (const entry of obligations) {
    const key = JSON.stringify([entry.command.argv, entry.command.cwd, entry.command.origin]);
    const index = keys.indexOf(key);
    if (index === -1) {
      keys.push(key);
      groups.push([entry]);
    } else {
      groups[index]?.push(entry);
    }
  }
  return groups;
};

/**
 * Run one leg for the selected obligations.
 *
 * The base leg materializes the merge-base tree by digest with the change's
 * test files added once; the candidate leg runs on the candidate. Every command
 * is decided and executed through the injected policy port inside the leg root.
 * A policy denial returns its refusal with nothing recorded; a completed run
 * records one vault evidence body and appends one gate.run event per obligation.
 */
export const runObligationLeg = async (
  input: ObligationRunInput,
): Promise<ObligationRunOutcome> => {
  if (input.leg !== "base" && input.leg !== "candidate") {
    return refusal(
      "change.schema.invalid",
      `the leg ${String(input.leg)} is not one of base or candidate`,
    );
  }
  if (input.scope !== undefined && !isObligationRunScope(input.scope)) {
    return refusal(
      "change.schema.invalid",
      `the scope ${String(input.scope)} is not one of ${OBLIGATION_RUN_SCOPES.join(", ")}`,
    );
  }
  const attempts = input.attempts ?? 1;
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) {
    return refusal(
      "change.schema.invalid",
      `the attempt count ${String(input.attempts)} must be an integer between 1 and 10`,
    );
  }
  const selection = selectObligationRunTargets(input.contract, {
    leg: input.leg,
    ...(input.scope === undefined ? {} : { scope: input.scope }),
    ...(input.obligationId === undefined ? {} : { obligationId: input.obligationId }),
  });
  if (!selection.ok) return selection;
  const environment =
    input.environmentFingerprint ??
    (input.environmentFacts === undefined
      ? undefined
      : obligationEnvironmentFingerprint(input.environmentFacts));
  if (environment === undefined || environment.length === 0) {
    return refusal("change.schema.invalid", "the environment fingerprint is missing");
  }
  const candidate = input.git.headSha();
  if (candidate === undefined || candidate.length === 0) {
    return refusal(
      "change.ref.unresolved",
      "the candidate HEAD cannot be resolved, so no leg can be recorded",
    );
  }
  const mergeBase = input.git.mergeBase(input.baseRef);
  if (input.leg === "base" && (mergeBase === undefined || mergeBase.length === 0)) {
    return refusal(
      "change.ref.unresolved",
      `the merge base against ${input.baseRef} cannot be resolved, so the base leg cannot be materialized`,
    );
  }
  const testFiles = [
    ...new Set(
      selection.obligations
        .map((entry) => entry.testFile)
        .filter((path): path is string => path !== undefined && path.length > 0),
    ),
  ];
  const materialized =
    input.leg === "base"
      ? input.tree.materializeBase({ mergeBase: mergeBase as string, testFiles })
      : input.tree.candidate();
  if (!materialized.ok) return materialized;
  const cleanup =
    input.leg === "base" ? () => input.tree.cleanup(materialized.root) : () => undefined;
  try {
    const records: ObligationRunRecord[] = [];
    const payloads: ObligationGateRunPayload[] = [];
    const eventKeys: string[] = [];
    for (const group of groupObligations(selection.obligations)) {
      const first = group[0] as ResolvedRunObligation;
      const startedAt = input.nowMs();
      const attemptResults: ObligationAttemptResult[] = [];
      const attemptRecords: ObligationAttemptRecord[] = [];
      let lastAnalysis: AttemptAnalysis | undefined;
      let lastRecord: { result: string; decisionId: string; exitCode?: number } | undefined;
      for (let attemptIndex = 0; attemptIndex < attempts; attemptIndex += 1) {
        const run = await input.policy.run({
          argv: first.command.argv,
          cwd: first.command.cwd,
          origin: first.command.origin,
          allowlist: input.allowlist,
          ...(first.command.timeoutMs === undefined ? {} : { timeoutMs: first.command.timeoutMs }),
          worktreeRoot: materialized.root,
        });
        if (run.denial !== undefined) {
          const detail =
            run.denial.decisionId.length > 0
              ? `${run.denial.detail} (policy decision ${run.denial.decisionId})`
              : `${run.denial.detail} (policy decision denied)`;
          return refusal(
            run.denial.code.length > 0 ? run.denial.code : "change.command.not-allowed",
            detail,
          );
        }
        const outcome = run.record.outcome === "refused" ? "failed" : run.record.outcome;
        const analysis = analyseAttempt({
          stdout: run.stdout ?? "",
          stderr: run.stderr ?? "",
          exitCode: run.record.exitCode,
          timedOut: run.timedOut === true,
          outcome,
        });
        attemptResults.push(analysis.attempt);
        attemptRecords.push(analysis.record);
        lastAnalysis = analysis;
        lastRecord = {
          result: run.record.result,
          decisionId: run.record.decisionId,
          ...(run.record.exitCode === undefined ? {} : { exitCode: run.record.exitCode }),
        };
        if (analysis.attempt.outcome === "passed" || attemptIndex + 1 >= attempts) break;
      }
      const analysis = lastAnalysis;
      const last = lastRecord;
      if (analysis === undefined || last === undefined) {
        return refusal("state.write.failed", "the policy run produced no attempt result");
      }
      const classification = classifyObligationRun({
        selected: analysis.counts.selected,
        executed: analysis.counts.executed,
        passed: analysis.counts.passed,
        failed: analysis.counts.failed,
        skipped: analysis.counts.skipped,
        attempts: attemptResults,
      });
      const durationMs = Math.max(0, input.nowMs() - startedAt);
      const occurredAt = input.nowIso();
      const obligationIds = group.map((entry) => entry.obligation.id);
      const failingAttempt = [...attemptRecords]
        .reverse()
        .find((entry) => entry.failingTest !== undefined || entry.outputExcerpt !== undefined);
      const failureDiagnostics =
        failingAttempt === undefined
          ? undefined
          : {
              ...(failingAttempt.failingTest === undefined
                ? {}
                : { failingTest: failingAttempt.failingTest }),
              ...(failingAttempt.outputExcerpt === undefined
                ? {}
                : { outputExcerpt: failingAttempt.outputExcerpt }),
            };
      const sanitizedResult = redactFailureText(last.result);
      const evidenceBody = {
        schemaVersion: "delivery.obligation-run.evidence.v1",
        changeRef: input.contract.changeRef,
        obligationIds,
        leg: input.leg,
        status: classification.status,
        ...(classification.redKind === undefined ? {} : { redKind: classification.redKind }),
        ...(classification.reason === undefined ? {} : { reason: classification.reason }),
        counts: analysis.counts,
        candidate,
        ...(mergeBase === undefined ? {} : { mergeBase }),
        tree: materialized.tree,
        command: first.command.argv,
        cwd: first.command.cwd,
        origin: first.command.origin,
        result: sanitizedResult,
        decisionId: last.decisionId,
        durationMs,
        environmentFingerprint: environment,
        occurredAt,
        attempts: attemptRecords,
        ...(failureDiagnostics === undefined ? {} : { failureDiagnostics }),
      };
      const put = input.evidence.put({
        changeRef: input.contract.changeRef,
        kind: OBLIGATION_RUN_EVIDENCE_KIND,
        summary: `${obligationIds.join(", ")} ${input.leg} ${classification.status}`,
        body: new TextEncoder().encode(JSON.stringify(evidenceBody)),
        command: first.command.argv.join(" "),
        commit: candidate,
        tree: materialized.tree,
        environmentFingerprint: environment,
        attemptId: input.runId,
        nowMs: input.nowMs(),
        nowIso: occurredAt,
      });
      if (!put.ok) return refusal(put.code, put.detail);
      for (const entry of group) {
        const recordBase: ObligationRunRecord = {
          schemaVersion: OBLIGATION_RUN_SCHEMA_ID,
          changeRef: input.contract.changeRef,
          obligationId: entry.obligation.id,
          criterion: entry.obligation.criterion,
          leg: input.leg,
          scope: input.scope ?? (input.leg === "candidate" ? "all" : "acceptance"),
          status: classification.status,
          ...(classification.redKind === undefined ? {} : { redKind: classification.redKind }),
          counts: analysis.counts,
          candidate,
          ...(mergeBase === undefined ? {} : { mergeBase }),
          tree: materialized.tree,
          command: [...first.command.argv],
          cwd: first.command.cwd,
          origin: first.command.origin,
          result: sanitizedResult,
          decisionId: last.decisionId,
          durationMs,
          environmentFingerprint: environment,
          evidence: put.ref,
          occurredAt,
          attempts: attemptRecords,
          ...(classification.reason === undefined ? {} : { reason: classification.reason }),
          ...(classification.unexecuted === undefined
            ? {}
            : { unexecuted: classification.unexecuted }),
        };
        const payload: ObligationGateRunPayload = {
          subject: entry.obligation.id,
          leg: input.leg,
          tree: materialized.tree,
          candidate,
          command: [...first.command.argv],
          status: classification.status,
          counts: analysis.counts,
          durationMs,
          environment,
          evidence: put.ref,
          ...(classification.redKind === undefined ? {} : { redKind: classification.redKind }),
          ...(mergeBase === undefined ? {} : { mergeBase }),
          obligationDigest: entry.obligationDigest,
          watchlistDigest: entry.watchlistDigest,
          origin: first.command.origin,
          result: sanitizedResult,
          decisionId: last.decisionId,
          ...(classification.reason === undefined ? {} : { reason: classification.reason }),
        };
        const eventKey = obligationGateRunEventKey({
          changeRef: input.contract.changeRef,
          obligationId: entry.obligation.id,
          leg: input.leg,
          candidate,
          tree: materialized.tree,
          evidence: put.ref,
        });
        const request: CapsuleProducerRequest = {
          changeRef: input.contract.changeRef,
          writer: "verify",
          kind: "gate.run",
          eventKey,
          payload,
          runId: input.runId,
          occurredAt,
        };
        const appended = input.capsule.append(request);
        if (!appended.ok) {
          return refusal(appended.code, appended.detail);
        }
        const record: ObligationRunRecord = { ...recordBase, eventKey };
        records.push(record);
        payloads.push(payload);
        eventKeys.push(eventKey);
      }
    }
    return { ok: true, records, payloads, eventKeys };
  } finally {
    try {
      cleanup();
    } catch {
      // The materialized base tree is scratch; a failed cleanup never changes the result.
    }
  }
};
