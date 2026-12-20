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
  BrandIdentity,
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
    const verdict = classifyVerifyChange({ changeRef, document, registry });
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

const isGatesReport = (data: unknown): data is VerifyGatesReport =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly target?: unknown }).target === "gates";

type QualityGatesReportData = {
  readonly target: "gates";
  readonly mode: "quality-gates";
  readonly changeRef: string;
  readonly summary: {
    readonly passed: number;
    readonly failed: number;
    readonly gates: number;
  };
  readonly gates: readonly {
    readonly id: string;
    readonly verdict: string;
    readonly reason: string;
  }[];
  readonly capsule?: {
    readonly appended?: boolean;
    readonly code?: string;
  };
};

const isQualityGatesReport = (data: unknown): data is QualityGatesReportData => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;
  const record = data as {
    readonly target?: unknown;
    readonly mode?: unknown;
    readonly changeRef?: unknown;
    readonly summary?: unknown;
    readonly gates?: unknown;
    readonly capsule?: unknown;
  };
  if (record.target !== "gates" || record.mode !== "quality-gates") return false;
  if (typeof record.changeRef !== "string") return false;
  if (record.capsule !== undefined) {
    if (
      typeof record.capsule !== "object" ||
      record.capsule === null ||
      Array.isArray(record.capsule)
    ) {
      return false;
    }
    const capsule = record.capsule as {
      readonly appended?: unknown;
      readonly code?: unknown;
    };
    if (capsule.appended !== undefined && typeof capsule.appended !== "boolean") return false;
    if (capsule.code !== undefined && typeof capsule.code !== "string") return false;
  }
  if (
    typeof record.summary !== "object" ||
    record.summary === null ||
    Array.isArray(record.summary)
  ) {
    return false;
  }
  const summary = record.summary as {
    readonly passed?: unknown;
    readonly failed?: unknown;
    readonly gates?: unknown;
  };
  if (
    typeof summary.passed !== "number" ||
    typeof summary.failed !== "number" ||
    typeof summary.gates !== "number"
  ) {
    return false;
  }
  if (!Array.isArray(record.gates)) return false;
  return record.gates.every((gate) => {
    if (typeof gate !== "object" || gate === null || Array.isArray(gate)) return false;
    const entry = gate as {
      readonly id?: unknown;
      readonly verdict?: unknown;
      readonly reason?: unknown;
    };
    return (
      typeof entry.id === "string" &&
      typeof entry.verdict === "string" &&
      typeof entry.reason === "string"
    );
  });
};

const renderQualityGatesHuman = (report: QualityGatesReportData, brand: BrandIdentity): string => {
  const headerVerdict = report.summary.failed === 0 ? "pass" : "fail";
  const header = `${brand.binaryName} verify gates ${report.changeRef}  ${headerVerdict}  ${String(report.summary.passed)}/${String(report.summary.gates)}`;
  const lines = report.gates.map((gate) => `${gate.id}  ${gate.verdict}  ${gate.reason}`);
  const capsule =
    report.capsule?.appended === false
      ? [`capsule: not appended (${report.capsule.code ?? "unknown"})`]
      : [];
  return `${[header, ...lines, ...capsule].join("\n")}\n`;
};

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
