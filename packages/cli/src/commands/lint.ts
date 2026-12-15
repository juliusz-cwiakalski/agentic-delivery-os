/**
 * `lint` command — read-only schema and format conformance (GH-179 C-3, PIN-1).
 *
 * The handler resolves the positional change ref and the additive target flags,
 * runs the pure rules over edge-parsed values, and returns data or a classified
 * failure. It never writes streams, never chooses an exit code, and never
 * mutates a target. The brand arrives through the injected invocation.
 *
 * The both-target invocation adds one read-only comparison after both
 * conformance checks pass: each ledger-backed canonical phase's document
 * `completed` must equal the verified fold's, and the first divergence is
 * `lint.phases.divergent`. Detection never repairs a document.
 *
 * `lint change <ref>` (GH-435 F-4) is the additive target over one stored
 * contract: nine ordered steps, the first failure short-circuits, a warning
 * never changes the exit, and either verdict appends one non-gating
 * `gate.outcome` under the `verify` writer. The whole-change target keeps its
 * verdict and stays the last validation, never the first.
 */
import {
  canonicalOpenItemsBytes,
  capsuleDisclosureOf,
  capsuleGateEventKey,
  comparedPhaseCount,
  firstPhaseDivergence,
  LINT_CHANGE_GATE_SET,
  lintChange,
  type LintChangeReport,
  type LintChangeRuntime,
  lintPmNotes,
  parseOpenItemsValue,
  type PhaseDivergence,
  type PmNotesLintFinding,
  validatePlan,
} from "@delivery-os/core";
import {
  type CapsuleDisclosure,
  type CapsuleProducerPort,
  DIVERGENT_VALUE_BOUND,
  LINT_DOCUMENT_UNREADABLE_CODE,
  type PhaseStateProjection,
  type PlanArtifactRead,
  type PlanYamlParser,
  type PmNotesParseFailure,
  type StateFailure,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";

/** A pm-notes target read: values, absence, or a safe parse failure. */
export type LintPmNotesRead =
  | { readonly ok: true; readonly file: string; readonly value: unknown }
  | { readonly ok: false; readonly reason: "missing" }
  | {
      readonly ok: false;
      readonly reason: "malformed";
      readonly file: string;
      readonly parseFailure: PmNotesParseFailure;
    };

/**
 * A registry target read: verified evidence, or a classified state failure.
 *
 * `fold` is the additive field (DM-8, TDR-0055 §4): the verified ledger fold the
 * both-target divergence comparison reads. The delivered fields keep their
 * values and types; a read that exposes no ledger omits the fold and the
 * comparison has nothing to compare.
 */
export type LintRegistryRead =
  | {
      readonly ok: true;
      readonly verifiedEmpty: boolean;
      readonly recordCount: number;
      readonly verification: readonly string[];
      readonly projection: { readonly present: boolean };
      readonly fold?: PhaseStateProjection;
    }
  | { readonly ok: false; readonly error: StateFailure };

/** The open-items target read: verified-empty, bytes, or a classified damage. */
export type LintOpenItemsRead =
  | { readonly ok: true; readonly file: string; readonly bytes: string; readonly value: unknown }
  | { readonly ok: false; readonly reason: "missing" }
  | {
      readonly ok: false;
      readonly reason: "malformed";
      readonly file: string;
      readonly detail?: string;
    }
  | { readonly ok: false; readonly error: StateFailure };

/** Everything the lint surface reads; all I/O and state access is injected. */
export type LintCommandRuntime = {
  readonly readPmNotes: (changeRef: string) => LintPmNotesRead;
  readonly readRegistry: (changeRef: string) => LintRegistryRead;
  /** The additive plan target: absent when the surface is not configured. */
  readonly readPlan?: (changeRef: string) => PlanArtifactRead;
  /** The additive open-items target: the tool-written change-folder store. */
  readonly readOpenItems?: (changeRef: string) => LintOpenItemsRead;
  readonly parseYaml?: PlanYamlParser;
  /**
   * The additive `change` target (GH-435 F-4): the nine ordered steps over one
   * stored contract. Absent refuses the target as unconfigured without touching
   * a byte. A provider resolves the runtime's per-change facts (the milestone
   * expectation) before the run; a static object is used as it arrives.
   */
  readonly change?: LintChangeRuntime | ((changeRef: string) => Promise<LintChangeRuntime>);
  /** The head SHA the `gate.outcome` records; absent appends no event. */
  readonly readHeadSha?: () => Promise<string | undefined>;
  /** The delivered capsule producer the non-gating `gate.outcome` appends through. */
  readonly capsule?: CapsuleProducerPort;
};

type TargetSuccess = { readonly ok: true; readonly data: Record<string, unknown> };
type TargetFailure = { readonly ok: false; readonly error: Record<string, unknown> };

/** A pm-notes conformance success that keeps the parsed document for the compare. */
type PmNotesTargetOutcome = TargetSuccess & { readonly document: unknown };
/** A registry conformance success that carries the additive verified fold. */
type RegistryTargetOutcome = TargetSuccess & {
  readonly fold: PhaseStateProjection | undefined;
};

const boundedValue = (value: string | null): string =>
  value === null
    ? "null"
    : value.length <= DIVERGENT_VALUE_BOUND
      ? value
      : `${value.slice(0, DIVERGENT_VALUE_BOUND)}…`;

/**
 * The classified `lint.phases.divergent` failure: the phase id, both bounded
 * values and the operator remediation. Detection never repairs (C-4).
 */
const divergenceFailure = (divergence: PhaseDivergence): TargetFailure => ({
  ok: false,
  error: {
    kind: "lint",
    code: "lint.phases.divergent",
    summary: `phases.${divergence.phaseId}.completed diverges from the registry fold: document=${boundedValue(
      divergence.documentCompleted,
    )} fold=${boundedValue(
      divergence.foldCompleted,
    )} (re-derive the document from \`workflow status\`, or record the missing transition through the workflow guard)`,
  },
});

const locationText = (finding: PmNotesLintFinding): string => {
  const { location } = finding;
  switch (location.kind) {
    case "document":
      return "document";
    case "top-level":
      return location.key;
    case "phase":
      return `phases.${location.phaseId}${location.field === undefined ? "" : `.${location.field}`}`;
    case "collection": {
      const base = `${location.collection}[${location.index}]`;
      return location.field === undefined ? base : `${base}.${location.field}`;
    }
  }
};

const findingError = (finding: PmNotesLintFinding): TargetFailure => ({
  ok: false,
  error: {
    kind: "lint",
    code: finding.code,
    summary: `${finding.detail} (at ${locationText(finding)})`,
  },
});

const pmNotesTarget = (
  runtime: LintCommandRuntime,
  changeRef: string,
): PmNotesTargetOutcome | TargetFailure => {
  const read = runtime.readPmNotes(changeRef);
  if (!read.ok && read.reason === "missing") {
    return {
      ok: false,
      error: {
        kind: "lint",
        code: "lint.target.missing",
        summary: `pm-notes target is missing for ${changeRef}`,
      },
    };
  }
  if (!read.ok) {
    const verdict = lintPmNotes({ ok: false, parseFailure: read.parseFailure });
    return verdict.ok ? { ok: true, data: {}, document: undefined } : findingError(verdict.finding);
  }
  const verdict = lintPmNotes({ ok: true, value: read.value });
  if (!verdict.ok) return findingError(verdict.finding);
  return {
    ok: true,
    data: {
      changeRef,
      target: "pm-notes",
      variant: verdict.variant,
      evidence: { class: "conforms", file: read.file },
    },
    document: read.value,
  };
};

const registryTarget = (
  runtime: LintCommandRuntime,
  changeRef: string,
): RegistryTargetOutcome | TargetFailure => {
  const read = runtime.readRegistry(changeRef);
  if (!read.ok) return { ok: false, error: { ...read.error } };
  return {
    ok: true,
    data: {
      changeRef,
      target: "registry",
      evidence: {
        class: read.verifiedEmpty ? "verified-empty" : "verified",
        target: "registry",
        recordCount: read.recordCount,
        verification: read.verification,
        projection: read.projection,
      },
    },
    fold: read.fold,
  };
};

const invocationError = (summary: string): { readonly error: Record<string, unknown> } => ({
  error: { kind: "input", code: "input.value.rejected", summary },
});

type PlanDocumentReport = {
  readonly path: string;
  readonly verdict: "valid" | "invalid" | "unreadable";
  readonly errors: readonly Record<string, unknown>[];
};

const planTarget = (
  runtime: LintCommandRuntime,
  changeRef: string,
): TargetSuccess | TargetFailure => {
  if (runtime.readPlan === undefined || runtime.parseYaml === undefined) {
    return {
      ok: false,
      error: {
        kind: "input",
        code: "input.value.rejected",
        summary: "the plan lint target is not configured",
      },
    };
  }
  const read = runtime.readPlan(changeRef);
  const path = read.ok ? read.artifact.path : (read.path ?? `chg-${changeRef}-plan.yaml`);
  if (!read.ok && read.reason === "unreadable") {
    const document: PlanDocumentReport = {
      path,
      verdict: "unreadable",
      errors: [
        {
          code: LINT_DOCUMENT_UNREADABLE_CODE,
          location: { field: "artifact" },
          detail: "the plan document could not be read or decoded",
        },
      ],
    };
    return { ok: true, data: { changeRef, target: "plan", documents: [document] } };
  }
  const verdict = validatePlan({
    workItemRef: changeRef,
    read,
    parseYaml: runtime.parseYaml,
  });
  const document: PlanDocumentReport = {
    path,
    verdict: verdict.verdict,
    errors: verdict.errors.map((error) => ({
      code: error.code,
      location: {
        ...(error.phase === undefined ? {} : { phase: error.phase }),
        field: error.field,
      },
      detail: error.problem,
    })),
  };
  return { ok: true, data: { changeRef, target: "plan", documents: [document] } };
};

/**
 * Build the lint command definition. Target selection follows PIN-1: a bare
 * invocation targets pm-notes; `--registry` targets the registry; both flags
 * target both, checked pm-notes first so the first failure wins.
 */
type OpenItemsTargetOutcome =
  | { readonly ok: true; readonly data: Record<string, unknown> }
  | { readonly ok: false; readonly error: Record<string, unknown> };

/**
 * The `--open-items` target (GH-434 F-5, AC-F5-1): schema conformance and the
 * canonical-divergence verdict. An absent file is verified-empty, never a
 * failure; a non-canonical emission is `change.canonical.diverges`; a schema
 * failure is `change.schema.invalid`. The target never repairs.
 */
const openItemsTarget = (
  runtime: LintCommandRuntime,
  changeRef: string,
): OpenItemsTargetOutcome => {
  if (runtime.readOpenItems === undefined) {
    return {
      ok: false,
      error: {
        kind: "lint",
        code: LINT_DOCUMENT_UNREADABLE_CODE,
        summary: "the open-items target is not configured",
      },
    };
  }
  const read = runtime.readOpenItems(changeRef);
  if (!read.ok) {
    if ("error" in read) {
      const failure = read.error;
      return {
        ok: false,
        error: {
          kind: failure.kind,
          code: failure.code,
          consequence: failure.consequence,
          location: failure.location,
        },
      };
    }
    if (read.reason === "missing") {
      return { ok: true, data: { target: "open-items", changeRef, verdict: "absent" } };
    }
    return {
      ok: false,
      error: {
        kind: "change",
        code: "change.schema.invalid",
        summary: `the open-items document ${read.file} is not readable (${read.detail ?? read.reason})`,
      },
    };
  }
  const parsed = parseOpenItemsValue(read.value);
  if (!parsed.ok) {
    const first = parsed.issues[0];
    return {
      ok: false,
      error: {
        kind: "change",
        code: "change.schema.invalid",
        summary: `${read.file}: ${first?.field ?? "document"} ${first?.detail ?? "is invalid"}`,
      },
    };
  }
  if (canonicalOpenItemsBytes(parsed.document) !== read.bytes) {
    return {
      ok: false,
      error: {
        kind: "change",
        code: "change.canonical.diverges",
        summary: `${read.file}: the document does not re-emit its canonical bytes; run state repair`,
      },
    };
  }
  return { ok: true, data: { target: "open-items", changeRef, verdict: "valid", file: read.file } };
};

/**
 * Append the one non-gating `gate.outcome` a `lint change` run records
 * (EVT-GATE-OUTCOME, AC-F4-6): the delivered `verify` writer, the delivered
 * `gateSet`/`headSha`/`gates` payload and no new kind. The append never changes
 * the run's verdict; a refusal is disclosed beside it.
 */
const appendLintGate = async (
  runtime: LintCommandRuntime,
  changeRef: string,
  report: LintChangeReport | undefined,
): Promise<CapsuleDisclosure | undefined> => {
  if (runtime.capsule === undefined || runtime.readHeadSha === undefined) return undefined;
  if (report === undefined) return undefined;
  const headSha = (await runtime.readHeadSha()) ?? "";
  if (headSha.length === 0) {
    // F-32: the skip is disclosed beside the verdict, never silent.
    return {
      appended: false,
      eventKey: "",
      code: "capsule.append-skipped",
      detail: "the head SHA is unreadable, so no gate.outcome was appended",
    };
  }
  const eventKey = capsuleGateEventKey(LINT_CHANGE_GATE_SET, headSha);
  const gates = report.steps.map((step) => ({
    gateId: step.id,
    verdict: step.status,
    reason: step.findings[0]?.code ?? (step.warnings.length > 0 ? "warn" : "clean"),
  }));
  try {
    return capsuleDisclosureOf(
      runtime.capsule.append({
        changeRef,
        writer: "verify",
        kind: "gate.outcome",
        eventKey,
        payload: { gateSet: LINT_CHANGE_GATE_SET, headSha, gates },
      }),
      eventKey,
    );
  } catch {
    return {
      appended: false,
      eventKey,
      code: "capsule.append-failed",
      detail: "the capsule append threw",
    };
  }
};

/**
 * The `change` target (GH-435 F-4, AC-F4-1..AC-F4-6): the nine ordered steps
 * over the one stored contract, the report echoed on success, the first code as
 * the classified failure and the one non-gating `gate.outcome` on either
 * verdict. It writes no artifact byte: the event is the capsule's, not an
 * artifact.
 */
const changeTarget = async (
  runtime: LintCommandRuntime,
  changeRef: string,
): Promise<
  | { readonly ok: true; readonly data: Record<string, unknown> }
  | { readonly ok: false; readonly error: Record<string, unknown> }
> => {
  if (runtime.change === undefined) {
    return {
      ok: false,
      error: {
        kind: "lint",
        code: LINT_DOCUMENT_UNREADABLE_CODE,
        summary: "the change target is not configured",
      },
    };
  }
  const changeRuntime =
    typeof runtime.change === "function" ? await runtime.change(changeRef) : runtime.change;
  const outcome = lintChange(changeRuntime, changeRef);
  const disclosure = await appendLintGate(runtime, changeRef, outcome.report);
  if (!outcome.ok) {
    return {
      ok: false,
      error: {
        kind: outcome.code.startsWith("lint.") ? "lint" : "change",
        code: outcome.code,
        summary: [
          outcome.detail,
          ...(outcome.remediationHint === undefined ? [] : [outcome.remediationHint]),
          ...(outcome.finding === undefined ? [] : [`finding ${outcome.finding}`]),
        ].join("; "),
        ...(outcome.remediationHint === undefined
          ? {}
          : { remediationHint: outcome.remediationHint }),
        detail: {
          ...(outcome.field === undefined ? {} : { field: outcome.field }),
          ...(outcome.finding === undefined ? {} : { finding: outcome.finding }),
          ...(outcome.report === undefined ? {} : { report: outcome.report }),
          ...(disclosure === undefined ? {} : { gateOutcome: disclosure }),
        },
      },
    };
  }
  return {
    ok: true,
    data: {
      ...outcome.report,
      ...(disclosure === undefined ? {} : { gateOutcome: disclosure }),
    },
  };
};

export const createLintCommandDefinition = (runtime: LintCommandRuntime): CommandDefinition => ({
  flags: ["--pm-notes", "--registry", "--open-items"],
  positionals: { max: 2 },
  humanSuccess: true,
  exitProjection: (data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return "success";
    const record = data as {
      readonly target?: unknown;
      readonly documents?: unknown;
      readonly verdict?: unknown;
    };
    if (record.verdict === "fail") return "user-validation";
    if (record.target !== "plan" || !Array.isArray(record.documents)) return "success";
    const verdicts = record.documents
      .filter(
        (entry): entry is { readonly verdict?: unknown } =>
          typeof entry === "object" && entry !== null,
      )
      .map((entry) => entry.verdict);
    if (verdicts.includes("unreadable")) return "platform-provider";
    return verdicts.includes("invalid") ? "user-validation" : "success";
  },
  handler: async ({ flags, positionals }) => {
    if (positionals[0] === "plan") {
      if (positionals.length !== 2) {
        return invocationError("lint plan requires exactly one change ref");
      }
      if (flags["--registry"] === true || flags["--pm-notes"] === true) {
        return invocationError("lint plan cannot be combined with another target");
      }
      return planTarget(runtime, positionals[1] as string);
    }
    if (positionals[0] === "change") {
      if (positionals.length !== 2) {
        return invocationError("lint change requires exactly one change ref");
      }
      if (
        flags["--registry"] === true ||
        flags["--pm-notes"] === true ||
        flags["--open-items"] === true
      ) {
        return invocationError("lint change cannot be combined with another target");
      }
      const result = await changeTarget(runtime, positionals[1] as string);
      return result.ok ? { data: result.data } : { error: result.error };
    }
    if (positionals.length !== 1) {
      return invocationError("lint requires exactly one change ref");
    }
    const changeRef = positionals[0] as string;
    const registrySelected = flags["--registry"] === true;
    const openItemsSelected = flags["--open-items"] === true;
    const pmNotesSelected =
      flags["--pm-notes"] === true || !(registrySelected || openItemsSelected);
    const targets: Record<string, unknown>[] = [];
    let document: unknown;
    let fold: PhaseStateProjection | undefined;
    if (pmNotesSelected) {
      const result = pmNotesTarget(runtime, changeRef);
      if (!result.ok) return { error: result.error };
      document = result.document;
      targets.push(result.data);
    }
    if (registrySelected) {
      const result = registryTarget(runtime, changeRef);
      if (!result.ok) return { error: result.error };
      fold = result.fold;
      targets.push(result.data);
    }
    if (openItemsSelected) {
      const result = openItemsTarget(runtime, changeRef);
      if (result.ok === false) return { error: result.error };
      targets.push(result.data);
    }
    // The both-target comparison runs only after both conformance checks passed,
    // so a malformed document is still reported as malformed (API-5). It reads
    // the two already-read surfaces and writes nothing.
    if (pmNotesSelected && registrySelected) {
      if (document === undefined || fold === undefined) {
        return { data: { changeRef, targets, divergence: { compared: 0, findings: 0 } } };
      }
      const divergence = firstPhaseDivergence(document, fold);
      if (divergence !== undefined) return { error: divergenceFailure(divergence).error };
      return {
        data: {
          changeRef,
          targets,
          divergence: { compared: comparedPhaseCount(fold), findings: 0 },
        },
      };
    }
    return {
      data: targets.length === 1 ? targets[0] : { changeRef, targets },
    };
  },
});
