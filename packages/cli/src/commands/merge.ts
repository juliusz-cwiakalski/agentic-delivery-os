/**
 * `merge <ref> [--dry-run] [--waive <gate-id> --waived-by <principal>]` (GH-225
 * F-1..F-8).
 *
 * The handler validates grammar before any read, resolves the declared gate set
 * and freshness bound from the injected configuration, then runs the pure
 * transaction over injected ports. It returns data or one classified failure
 * and never writes a stream or chooses an exit digit. GH-546: a merged report
 * also carries the additive optional typed `archive` outcome and its ordered
 * `archive-tag` post-landing step; the human renderer prints the outcome.
 */
import {
  type MergeFailure,
  type MergeTransactionConfig,
  type MergeTransactionPorts,
  runMergeTransaction,
} from "@delivery-os/core";
import {
  MERGE_MAX_REASON_CHARS,
  type MergeDryRunReport,
  type MergeReport,
  type MergeWaiverDeclaration,
  type PushTiming,
  QUEUE_REF_PATTERN,
} from "@delivery-os/core/contracts";
import type { CommandDefinition, CommandHandler } from "../index.js";
import { renderDryRunHuman, renderMergeHuman, renderMergeRefusal } from "../output/merge-text.js";

/**
 * The one declared work-item-ref grammar this surface accepts.
 *
 * It is the delivered contract's own pattern (`QUEUE_REF_PATTERN`), so the
 * command that validates a ref and the composition that resolves it cannot
 * disagree: a prefix carrying a digit (`ABC2-12`) is the same ref in both.
 */
const CHANGE_REF_GRAMMAR = new RegExp(QUEUE_REF_PATTERN, "u");

/** A resolved merge configuration, or a classified configuration failure. */
export type MergeConfigRead =
  | { readonly ok: true; readonly config: MergeTransactionConfig }
  | { readonly ok: false; readonly code: string; readonly detail?: string };

/** Everything the merge surface needs, injected by the edge. */
export type MergeCommandRuntime = {
  readonly readConfig: (changeRef: string) => MergeConfigRead;
  readonly createPorts: (changeRef: string) => MergeTransactionPorts;
  /**
   * GH-495 DEC-06: release the landed ref's standing `peak-window` park, called
   * only after a `merged` outcome (a fresh landing or a replay). A refusal
   * writes nothing and never rewrites the landed report; an absent act keeps
   * the delivered composition.
   */
  readonly releasePeakParks?: (changeRef: string) => boolean;
  /**
   * GH-568 AC-14: serialize a whole merge invocation for one change under the
   * invoking store's identity so concurrent invocations cannot double-list,
   * double-record or double-land. Absent runs immediately.
   */
  readonly runSerialized?: <T>(changeRef: string, run: () => Promise<T>) => Promise<T>;
  /**
   * GH-565 PH-03: the non-gating post-merge landing-pass hook. Called after
   * the delivered transaction runs (never on a dry run or when the hook is
   * absent); a fault is swallowed and never alters the merge verdict.
   */
  readonly afterMergeOutcome?: (
    changeRef: string,
    outcome: {
      readonly dryRun: boolean;
      readonly result: "merged" | "dry-run" | "refused";
    },
  ) => Promise<readonly string[] | undefined> | readonly string[] | undefined;
  /**
   * GH-659 DEC-04: the recorded-timestamp timing projection read for a merged
   * report only. Absent keeps the delivered merged report shape unchanged; a
   * thrown read never rewrites a merged report.
   */
  readonly readTiming?: (changeRef: string, headSha?: string) => PushTiming;
};

type MergeFailureEnvelope = {
  readonly ok: false;
  readonly error: Record<string, unknown>;
  readonly warnings?: readonly string[];
};

type MergeSuccess = {
  readonly ok: true;
  readonly data: MergeReport | MergeDryRunReport;
  /**
   * A bounded disclosure that never rewrites the landed report (GH-495
   * RFIND-17): a failed post-landing park release is reported here.
   */
  readonly warnings?: readonly string[];
};

const GRAMMAR_SUMMARY = "result=refused; condition=merge.grammar";

/**
 * The bounded disclosure a failed landed-ref `peak-window` park release emits
 * (GH-495 RFIND-17, DEC-06): the merge still reports merged, the park stands,
 * and the failure is observable through the envelope's warning channel.
 */
const PEAK_PARK_RELEASE_FAILED_WARNING =
  "merge.park-release-failed: the landed ref's peak-window park release did not land; the park stands";

const grammarFailure = (): MergeFailureEnvelope => ({
  ok: false,
  error: {
    kind: "input",
    code: "input.value.rejected",
    summary: `${GRAMMAR_SUMMARY}; remediation=declare merge <ref> with optional --dry-run and a paired --waive/--waived-by`,
  },
});

const configFailure = (read: {
  readonly code: string;
  readonly detail?: string;
}): MergeFailureEnvelope => ({
  ok: false,
  error: {
    kind: "config",
    code: read.code,
    summary: `result=refused; condition=${read.code}${read.detail === undefined ? "" : `; evidence=${read.detail}`}`,
  },
});

const failureEnvelope = (failure: MergeFailure, ref: string): MergeFailureEnvelope => {
  // The forwarded credential projection (DEC-14) rides the envelope beside the
  // trusted-refusal marker as projection data, so a scripted consumer reads the
  // classified tokens without re-deriving them from the summary text.
  const evidence = failure.evidence;
  const projection =
    evidence.credentialSource === undefined &&
    evidence.credentialReason === undefined &&
    evidence.credentialRemedy === undefined
      ? undefined
      : {
          ...(evidence.credentialSource === undefined ? {} : { source: evidence.credentialSource }),
          ...(evidence.credentialReason === undefined ? {} : { reason: evidence.credentialReason }),
          ...(evidence.credentialRemedy === undefined ? {} : { remedy: evidence.credentialRemedy }),
        };
  return {
    ok: false,
    error: {
      kind: failure.domainKind,
      code: failure.code,
      summary: renderMergeRefusal(failure, ref),
      // The merge credential refusal's prose is identifier-only (the reference
      // name, the environment variable, the operation), so the narrow
      // trusted-refusal marker lets the summary through the config-shaped
      // suppression instead of reducing it to the row's own summary (AC-F3-2).
      ...(failure.code === "config.credential.missing" ? { trustedRefusal: true } : {}),
      ...(projection === undefined ? {} : { credential: projection }),
    },
  };
};

const declarationOf = (
  flags: Readonly<Record<string, string | true>>,
): MergeWaiverDeclaration | undefined => {
  const gateId = flags["--waive"];
  if (typeof gateId !== "string" || gateId.length === 0) return undefined;
  const rawAuthorizer = flags["--waived-by"];
  const authorizer = typeof rawAuthorizer === "string" ? rawAuthorizer : "";
  const reason = flags["--waive-reason"];
  const fixTicket = flags["--waive-fix-ticket"];
  return {
    gateId,
    authorizer,
    ...(typeof reason === "string" ? { reason: reason.slice(0, MERGE_MAX_REASON_CHARS) } : {}),
    ...(typeof fixTicket === "string" ? { fixTicket } : {}),
  };
};

const validWaiverGrammar = (flags: Readonly<Record<string, string | true>>): boolean => {
  const hasWaive = Object.hasOwn(flags, "--waive");
  const hasBy = Object.hasOwn(flags, "--waived-by");
  const hasFixTicket = Object.hasOwn(flags, "--waive-fix-ticket");
  if (!hasWaive) return !hasBy && !hasFixTicket;
  const gateId = flags["--waive"];
  if (typeof gateId !== "string" || gateId.length === 0) return false;
  if (hasFixTicket) {
    // OQ-01: a provided fix-ticket reference must be a canonical work-item ref;
    // empty, whitespace, URL or slug values are refused at grammar time.
    const ticket = flags["--waive-fix-ticket"];
    if (typeof ticket !== "string" || !CHANGE_REF_GRAMMAR.test(ticket)) return false;
  }
  if (gateId === "ci-green") {
    // GH-568 AC-05: missing principal, reason or fix ticket reach authorization
    // so each declared refusal token answers, while a present blank principal
    // also reaches it as unresolvable-principal.
    return !hasBy || typeof flags["--waived-by"] === "string";
  }
  if (!hasBy) return false;
  const authorizer = flags["--waived-by"];
  return typeof authorizer === "string" && authorizer.trim().length > 0;
};

/** Build the merge command definition over the injected runtime. */
export const createMergeCommandDefinition = (runtime: MergeCommandRuntime): CommandDefinition => {
  const handler: CommandHandler = async (invocation) => {
    const ref = invocation.positionals[0];
    if (
      invocation.positionals.length !== 1 ||
      ref === undefined ||
      ref.length === 0 ||
      !CHANGE_REF_GRAMMAR.test(ref) ||
      !validWaiverGrammar(invocation.flags)
    ) {
      return grammarFailure();
    }
    const configRead = runtime.readConfig(ref);
    if (!configRead.ok) {
      return configFailure(configRead);
    }
    const declaration = declarationOf(invocation.flags);
    const run = () =>
      runMergeTransaction({
        changeRef: ref,
        dryRun: invocation.flags["--dry-run"] === true,
        reland: invocation.flags["--reland"] === true,
        waiverDeclarations: declaration === undefined ? [] : [declaration],
        config: configRead.config,
        ports: runtime.createPorts(ref),
      });
    const outcome =
      runtime.runSerialized === undefined ? await run() : await runtime.runSerialized(ref, run);
    let afterMergeWarnings: readonly string[] = [];
    if (runtime.afterMergeOutcome !== undefined) {
      try {
        const hooked = await runtime.afterMergeOutcome(ref, {
          dryRun: invocation.flags["--dry-run"] === true,
          result: outcome.kind,
        });
        if (Array.isArray(hooked)) {
          afterMergeWarnings = hooked.filter((entry): entry is string => typeof entry === "string");
        }
      } catch {
        // The landing pass is non-gating on the merge verdict.
      }
    }
    if (outcome.kind === "merged") {
      // GH-495 DEC-06/RFIND-17: landing releases the ref's own peak-window park,
      // so a later dispatch admission is no longer refused
      // `dispatch.resume-parked`. The replay-merged path converges here too. A
      // failed release writes nothing (the park stands), never rewrites the
      // landed report, and is disclosed through the bounded warning channel.
      const released = runtime.releasePeakParks?.(ref);
      const warnings = [
        ...(released === false ? [PEAK_PARK_RELEASE_FAILED_WARNING] : []),
        ...afterMergeWarnings,
      ];
      let timing: PushTiming | undefined;
      if (runtime.readTiming !== undefined) {
        try {
          timing = runtime.readTiming(ref, outcome.report.resolution?.headSha);
        } catch {
          timing = undefined;
        }
      }
      const report = timing === undefined ? outcome.report : { ...outcome.report, timing };
      return {
        ok: true,
        data: report,
        ...(warnings.length === 0 ? {} : { warnings }),
      } satisfies MergeSuccess;
    }
    if (outcome.kind === "dry-run") {
      return {
        ok: true,
        data: outcome.report,
        ...(afterMergeWarnings.length === 0 ? {} : { warnings: afterMergeWarnings }),
      } satisfies MergeSuccess;
    }
    const refused = failureEnvelope(outcome.failure, ref);
    return afterMergeWarnings.length === 0 ? refused : { ...refused, warnings: afterMergeWarnings };
  };
  return {
    flags: ["--dry-run", "--waive-reason", "--reland"],
    requiresValue: ["--waive", "--waived-by", "--waive-reason", "--waive-fix-ticket"],
    positionals: { max: 1 },
    humanSuccess: true,
    humanText: (data, brand) => {
      if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
      const result = (data as { readonly result?: unknown }).result;
      if (result === "merged") return renderMergeHuman(data as MergeReport, brand);
      if (result === "verified") return renderDryRunHuman(data as MergeDryRunReport, brand);
      return undefined;
    },
    handler,
  };
};

/** Recognise a merged report (used by the output layer and tests). */
export const isMergeReport = (data: unknown): data is MergeReport =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly result?: unknown }).result === "merged";

/** Recognise a dry-run report. */
export const isDryRunReport = (data: unknown): data is MergeDryRunReport =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly result?: unknown }).result === "verified";
