/**
 * `verify` command — read-only ledger verification and exit taxonomy (GH-177 C-1).
 *
 * Grammar is validated before any read: the handler accepts exactly
 * `["change", <ref>]` and rejects anything else with `input.value.rejected`.
 * It then reads the pm-notes target, classifies the document (terminal findings
 * stop with no registry read), applies the presence-tolerant registry overlay,
 * and returns data or a classified error. It never writes a stream, never
 * chooses an exit code, and never mutates a target.
 */
import {
  classifyVerifyChange,
  classifyVerifyDocument,
  isCrossRepositoryVerifyGatesReport,
  renderCrossRepositoryVerifyGatesHuman,
  renderVerifyGatesHuman,
} from "@delivery-os/core";
import type {
  PhaseTransitionRecord,
  PmNotesParseFailure,
  StateFailure,
  VerifyGatesReport,
  WorkflowShape,
} from "@delivery-os/core/contracts";
import type { CommandDefinition, CommandHandler } from "../index.js";
import {
  createVerifyDeployHandler,
  isDeployReport,
  renderDeployHuman,
  type VerifyDeployRuntime,
} from "./verify-deploy.js";
import {
  createVerifyGateRunHandler,
  isGateRunReport,
  renderGateRunHuman,
  type VerifyGateRunCommandRuntime,
} from "./verify-gate-run.js";
import {
  createVerifyGatesHandler,
  createVerifyGatesHeadHandler,
  createVerifyGatesQualityHandler,
  type VerifyGatesCommandRuntime,
} from "./verify-gates.js";

/** A pm-notes target read at the edge: values, absence, or a safe parse failure. */
export type VerifyPmNotesRead =
  | { readonly ok: true; readonly file: string; readonly text: string; readonly value: unknown }
  | { readonly ok: false; readonly reason: "missing" }
  | {
      readonly ok: false;
      readonly reason: "malformed";
      readonly file: string;
      readonly parseFailure: PmNotesParseFailure;
    };

/** A presence-tolerant verified registry read: evidence, or a state failure. */
export type VerifyRegistryRead =
  | {
      readonly ok: true;
      readonly present: boolean;
      readonly verifiedEmpty: boolean;
      readonly transitions: readonly PhaseTransitionRecord[];
      readonly recordCount: number;
    }
  | { readonly ok: false; readonly error: StateFailure };

/** One substituted review round reported by verify change (GH-599 DEC-04). */
export type VerifyReviewSubstitutionRead = {
  readonly round: number;
  readonly role: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile: string;
  readonly substituted: boolean;
  readonly independent: boolean;
  readonly nonIndependent: boolean;
  readonly independentReview: "satisfied" | "unsatisfied";
  readonly replacedSeat?: {
    readonly profile: string;
    readonly seat: string;
    readonly provider: string;
    readonly model: string;
  };
};

/** The shared review-seat read result verify change consumes (GH-599). */
export type VerifyReviewSeatsRead =
  | { readonly ok: true; readonly rounds: readonly VerifyReviewSubstitutionRead[] }
  | { readonly ok: false; readonly reason?: string };

/** Everything the verify surface reads; all I/O and state access is injected. */
export type VerifyCommandRuntime = {
  readonly readPmNotes: (changeRef: string) => VerifyPmNotesRead;
  readonly readRegistry: (changeRef: string) => VerifyRegistryRead;
  /**
   * The contract shape of the change, when the composition can read it (AC-16).
   * It decides the required phase set only when the pm-notes declares no
   * variant; absent keeps the delivered `full` fallback.
   */
  readonly readShape?: (changeRef: string) => WorkflowShape | undefined;
  /** The shared review-seat reader; absent or unreadable reports no substitution. */
  readonly readReviewSeats?: (changeRef: string) => VerifyReviewSeatsRead;
  /** The gates reads; absent means the `gates` subcommand is not composed. */
  readonly gates?: VerifyGatesCommandRuntime;
  /** The deploy reads; absent means the `deploy` subcommand is not composed. */
  readonly deploy?: VerifyDeployRuntime;
  /** The gate-run orchestration; absent means `gate-run` is not composed. */
  readonly gateRun?: VerifyGateRunCommandRuntime;
};

type VerifyFailure = { readonly ok: false; readonly error: Record<string, unknown> };
type VerifySuccess = { readonly ok: true; readonly data: Record<string, unknown> };

const GRAMMAR_SUMMARY = "result=failed; variant=unknown; missing=-";

const failure = (
  kind: "input" | "lint" | "verify" | "state",
  code: string,
  summary: string,
): VerifyFailure => ({ ok: false, error: { kind, code, summary } });

type VerifySubcommand = "change" | "gates" | "deploy" | "gate-run";

type ParsedVerifyGrammar = {
  readonly subcommand: VerifySubcommand;
  readonly changeRef: string;
};

/** Grammar runs before any runtime call (D4, AC-V14, GH-178 AC-F1-1). */
const parseGrammar = (positionals: readonly string[]): ParsedVerifyGrammar | VerifyFailure => {
  const subcommand = positionals[0];
  const changeRef = positionals[1];
  if (
    positionals.length !== 2 ||
    (subcommand !== "change" &&
      subcommand !== "gates" &&
      subcommand !== "deploy" &&
      subcommand !== "gate-run") ||
    changeRef === undefined ||
    changeRef.length === 0
  ) {
    return failure("input", "input.value.rejected", GRAMMAR_SUMMARY);
  }
  return { subcommand, changeRef };
};

const changeHandler =
  (runtime: VerifyCommandRuntime) =>
  (changeRef: string): VerifySuccess | VerifyFailure => {
    const read = runtime.readPmNotes(changeRef);
    if (!read.ok && read.reason === "missing") {
      return failure("lint", "lint.target.missing", GRAMMAR_SUMMARY);
    }
    const documentInput = read.ok
      ? { ok: true as const, value: read.value }
      : { ok: false as const, parseFailure: read.parseFailure };
    const shape = runtime.readShape?.(changeRef);
    const document = classifyVerifyDocument(documentInput, shape === undefined ? {} : { shape });
    if (!document.ok) return failure(document.kind, document.code, document.summary);

    const registry = runtime.readRegistry(changeRef);
    const reviewSeats = runtime.readReviewSeats?.(changeRef);
    const reviewSubstitutions =
      reviewSeats !== undefined && reviewSeats.ok ? reviewSeats.rounds : [];
    const verdict = classifyVerifyChange({
      changeRef,
      document,
      registry,
      ...(reviewSubstitutions.length === 0 ? {} : { reviewSubstitutions }),
    });
    if (!verdict.ok) return failure(verdict.kind, verdict.code, verdict.summary);
    return { ok: true, data: verdict.data };
  };

const gatesHandlerFor = (runtime: VerifyCommandRuntime): CommandHandler | undefined =>
  runtime.gates === undefined ? undefined : createVerifyGatesHandler(runtime.gates);

const deployHandlerFor = (runtime: VerifyCommandRuntime): CommandHandler | undefined =>
  runtime.deploy === undefined ? undefined : createVerifyDeployHandler(runtime.deploy);

const gateRunHandlerFor = (runtime: VerifyCommandRuntime): CommandHandler | undefined =>
  runtime.gateRun === undefined ? undefined : createVerifyGateRunHandler(runtime.gateRun);

const isHeadReport = (
  data: unknown,
): data is {
  readonly target: "gates";
  readonly mode: "head";
  readonly head: string;
  readonly verdict: "pass" | "fail" | "unknown";
  readonly reason: string;
  readonly runs: { readonly total: number };
  readonly boundMs?: number;
  readonly remedy?: string;
} =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly target?: unknown }).target === "gates" &&
  (data as { readonly mode?: unknown }).mode === "head";

const renderHeadHuman = (data: {
  readonly head: string;
  readonly verdict: string;
  readonly reason: string;
  readonly runs: { readonly total: number };
  readonly boundMs?: number;
  readonly remedy?: string;
}): string =>
  [
    "target=gates",
    `mode=head`,
    `head=${data.head}`,
    `verdict=${data.verdict}`,
    `reason=${data.reason}`,
    `runs=${String(data.runs.total)}`,
    ...(data.boundMs === undefined ? [] : [`boundMs=${String(data.boundMs)}`]),
    ...(data.remedy === undefined ? [] : [`remedy=${data.remedy}`]),
  ].join("\n") + "\n";

type QualityGatesFinishedStep = {
  readonly step: string;
  readonly verdict: string;
};

type QualityGatesHumanGate = {
  readonly id: string;
  readonly verdict: string;
  readonly reason: string;
};

type QualityGatesHumanData = {
  readonly target: "gates";
  readonly mode: "quality-gates";
  readonly changeRef: string;
  readonly gateSet?: string;
  readonly boundMs?: number;
  readonly boundOrigin?: string;
  readonly elapsedMs?: number;
  readonly steps?: readonly QualityGatesFinishedStep[];
  readonly gates?: readonly QualityGatesHumanGate[];
  readonly summary?: {
    readonly gates?: number;
    readonly passed?: number;
    readonly failed?: number;
  };
  readonly capsule?: {
    readonly appended?: boolean;
    readonly code?: string;
  };
};

const isQualityGatesReport = (data: unknown): data is QualityGatesHumanData =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly target?: unknown }).target === "gates" &&
  (data as { readonly mode?: unknown }).mode === "quality-gates";

const qualityGatesStepLines = (steps: readonly QualityGatesFinishedStep[]): string[] =>
  steps.map((entry) => `step=${entry.step} verdict=${entry.verdict}`);

const qualityGatesGateLines = (gates: readonly QualityGatesHumanGate[]): string[] =>
  gates.map((gate) => `${gate.id}  ${gate.verdict}  reason=${gate.reason}`);

const renderQualityGatesReportHuman = (report: QualityGatesHumanData, brand: string): string => {
  const failed =
    report.summary?.gates === undefined ? 0 : report.summary.gates - (report.summary.passed ?? 0);
  const verdict = failed > 0 ? "fail" : "pass";
  const total = report.summary?.gates ?? report.gates?.length ?? 0;
  const passed = report.summary?.passed ?? (verdict === "pass" ? total : 0);
  const capsule =
    report.capsule?.appended === false
      ? [`capsule: not appended (${report.capsule.code ?? "unknown"})`]
      : [];
  const lines = [
    `${brand} verify gates ${report.changeRef}  quality-gates  ${verdict}  ${String(passed)}/${String(total)}`,
    `boundMs=${String(report.boundMs ?? 0)} origin=${report.boundOrigin ?? "default"}`,
    `elapsedMs=${String(report.elapsedMs ?? 0)}`,
    ...qualityGatesStepLines(report.steps ?? []),
    ...qualityGatesGateLines(report.gates ?? []),
    ...capsule,
  ];
  return `${lines.join("\n")}\n`;
};

const renderQualityGatesHuman = (
  data: QualityGatesHumanData,
  brand: { readonly binaryName: string },
): string => renderQualityGatesReportHuman(data, brand.binaryName);

const qualityGatesDiagnosticLines = (diagnostics: unknown): string[] => {
  if (typeof diagnostics !== "object" || diagnostics === null || Array.isArray(diagnostics)) {
    return [];
  }
  const fields = diagnostics as Record<string, unknown>;
  const lines: string[] = [];
  if (typeof fields.failingStep === "string" && fields.failingStep.length > 0) {
    lines.push(`failingStep=${fields.failingStep}`);
  }
  if (Array.isArray(fields.failingCases)) {
    for (const entry of fields.failingCases) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      if (typeof item.step !== "string" || typeof item.test !== "string") continue;
      const file = typeof item.file === "string" && item.file.length > 0 ? ` | ${item.file}` : "";
      lines.push(`failingCase=${item.step} | ${item.test}${file}`);
    }
  }
  if (typeof fields.omittedCases === "number" && fields.omittedCases > 0) {
    lines.push(`omittedCases=${String(fields.omittedCases)}`);
  }
  if (typeof fields.omittedSteps === "number" && fields.omittedSteps > 0) {
    lines.push(`omittedSteps=${String(fields.omittedSteps)}`);
  }
  if (typeof fields.truncatedFields === "number" && fields.truncatedFields > 0) {
    lines.push(`truncatedFields=${String(fields.truncatedFields)}`);
  }
  if (typeof fields.parsing === "string" && fields.parsing.length > 0) {
    lines.push(`parsing=${fields.parsing}`);
  }
  if (typeof fields.limitation === "string" && fields.limitation.length > 0) {
    lines.push(`limitation=${fields.limitation}`);
  }
  if (Array.isArray(fields.evidence)) {
    for (const entry of fields.evidence) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      if (typeof item.proofId !== "string" || typeof item.status !== "string") continue;
      lines.push(`evidence=${item.proofId}=${item.status}`);
    }
  }
  if (typeof fields.omittedEvidence === "number" && fields.omittedEvidence > 0) {
    lines.push(`omittedEvidence=${String(fields.omittedEvidence)}`);
  }
  return lines;
};

const renderQualityGatesFailureHuman = (
  error: unknown,
  brand: { readonly binaryName: string },
): string | undefined => {
  if (typeof error !== "object" || error === null || Array.isArray(error)) return undefined;
  const record = error as Record<string, unknown>;
  if (record.code !== "verify.gates.failed") return undefined;
  const detail = record.detail;
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) return undefined;
  const report = (detail as Record<string, unknown>).report;
  if (typeof report !== "object" || report === null || Array.isArray(report)) return undefined;
  const facts = report as Record<string, unknown>;
  if (
    typeof facts.boundMs !== "number" ||
    typeof facts.boundOrigin !== "string" ||
    typeof facts.elapsedMs !== "number"
  ) {
    return undefined;
  }
  const steps = Array.isArray(facts.steps)
    ? facts.steps.filter(
        (entry): entry is QualityGatesFinishedStep =>
          typeof entry === "object" &&
          entry !== null &&
          !Array.isArray(entry) &&
          typeof (entry as Record<string, unknown>).step === "string" &&
          typeof (entry as Record<string, unknown>).verdict === "string",
      )
    : [];
  const gates = Array.isArray(facts.gates)
    ? facts.gates.filter(
        (entry): entry is QualityGatesHumanGate =>
          typeof entry === "object" &&
          entry !== null &&
          !Array.isArray(entry) &&
          typeof (entry as Record<string, unknown>).id === "string" &&
          typeof (entry as Record<string, unknown>).verdict === "string" &&
          typeof (entry as Record<string, unknown>).reason === "string",
      )
    : [];
  const timedOut = facts.timedOut === true;
  const changeRef = typeof facts.changeRef === "string" ? facts.changeRef : undefined;
  const diagnosticLines = qualityGatesDiagnosticLines(facts.diagnostics);
  const lines =
    changeRef !== undefined && gates.length > 0
      ? [
          `${brand.binaryName} verify gates ${changeRef}  quality-gates  fail  ${String(
            gates.filter((gate) => gate.verdict === "pass").length,
          )}/${String(gates.length)}`,
          `boundMs=${String(facts.boundMs)} origin=${facts.boundOrigin}`,
          `elapsedMs=${String(facts.elapsedMs)}`,
          ...(timedOut ? ["timedOut=true"] : []),
          ...qualityGatesStepLines(steps),
          ...qualityGatesGateLines(gates),
          ...diagnosticLines,
        ]
      : [
          "target=gates",
          "mode=quality-gates",
          "verdict=fail",
          `boundMs=${String(facts.boundMs)} origin=${facts.boundOrigin}`,
          `elapsedMs=${String(facts.elapsedMs)}`,
          ...(timedOut ? ["timedOut=true"] : []),
          ...qualityGatesStepLines(steps),
          ...diagnosticLines,
        ];
  return `${lines.join("\n")}\n`;
};

const isGatesReport = (data: unknown): data is VerifyGatesReport =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly target?: unknown }).target === "gates";

/**
 * Build the one verify command definition. `positionals.max` is two so a third
 * positional is rejected by the parser (`fallback.invocation`) before the
 * handler; `--head` and `--tier` are the declared value-taking flags, scoped to
 * `gates` and `gate-run` by the handler. The first positional dispatches
 * `change`, `gates`, `gate-run` or `deploy` after grammar validation.
 */
export const createVerifyCommandDefinition = (runtime: VerifyCommandRuntime): CommandDefinition => {
  const gatesHandler = gatesHandlerFor(runtime);
  const gatesHeadHandler =
    runtime.gates === undefined ? undefined : createVerifyGatesHeadHandler(runtime.gates);
  const gatesQualityHandler =
    runtime.gates === undefined ? undefined : createVerifyGatesQualityHandler(runtime.gates);
  const deployHandler = deployHandlerFor(runtime);
  const gateRunHandler = gateRunHandlerFor(runtime);
  return {
    // GH-412 R40: `--head` is a flag of the `gates` subcommand only; the
    // single definition parses it for the sibling forms too, which the handler
    // refuses before any read.
    flags: ["--head", "--tier", "--quality-gates"],
    requiresValue: ["--head", "--tier"],
    positionals: { max: 2 },
    humanSuccess: true,
    /**
     * A cross-repository negative report is data-bearing at exit 1; the
     * delivered single-target path keeps its error envelope and exit taxonomy.
     */
    exitProjection: (data) =>
      (isCrossRepositoryVerifyGatesReport(data) && data.overall === "fail") ||
      (isGateRunReport(data) && data.overall === "fail")
        ? "user-validation"
        : "success",
    humanText: (data, brand) =>
      isGateRunReport(data)
        ? renderGateRunHuman(data)
        : isHeadReport(data)
          ? renderHeadHuman(data)
          : isCrossRepositoryVerifyGatesReport(data)
            ? renderCrossRepositoryVerifyGatesHuman(data, brand)
            : isQualityGatesReport(data)
              ? renderQualityGatesHuman(data, brand)
              : isGatesReport(data)
                ? renderVerifyGatesHuman(data, brand)
                : isDeployReport(data)
                  ? renderDeployHuman(data, brand)
                  : undefined,
    humanFailureText: (error, brand) => renderQualityGatesFailureHuman(error, brand),
    handler: (invocation) => {
      const grammar = parseGrammar(invocation.positionals);
      if ("ok" in grammar && grammar.ok === false) {
        return { error: grammar.error };
      }
      if (!("changeRef" in grammar)) return grammar;
      const headFlag = invocation.flags["--head"];
      const tierFlag = invocation.flags["--tier"];
      if (
        headFlag !== undefined &&
        grammar.subcommand !== "gates" &&
        grammar.subcommand !== "gate-run"
      ) {
        return { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error };
      }
      if (invocation.flags["--quality-gates"] !== undefined && grammar.subcommand !== "gates") {
        return { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error };
      }
      if (tierFlag !== undefined && grammar.subcommand !== "gate-run") {
        return { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error };
      }
      if (grammar.subcommand === "gates") {
        if (
          invocation.flags["--head"] !== undefined &&
          invocation.flags["--quality-gates"] !== undefined
        ) {
          return { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error };
        }
        if (invocation.flags["--head"] !== undefined) {
          return gatesHeadHandler === undefined
            ? { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error }
            : gatesHeadHandler(invocation);
        }
        if (invocation.flags["--quality-gates"] !== undefined) {
          return gatesQualityHandler === undefined
            ? { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error }
            : gatesQualityHandler(invocation);
        }
        return gatesHandler === undefined
          ? { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error }
          : gatesHandler(invocation);
      }
      if (grammar.subcommand === "gate-run") {
        return gateRunHandler === undefined
          ? { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error }
          : gateRunHandler(invocation);
      }
      if (grammar.subcommand === "deploy") {
        return deployHandler === undefined
          ? { error: failure("input", "input.value.rejected", GRAMMAR_SUMMARY).error }
          : deployHandler(invocation);
      }
      const result = changeHandler(runtime)(grammar.changeRef);
      return result.ok ? { data: result.data } : { error: result.error };
    },
  };
};
