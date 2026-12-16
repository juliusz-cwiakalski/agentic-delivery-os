/**
 * The single shared commit act (GH-227 F-6, F-7, DEC-8, DEC-9).
 *
 * Ordering is binding: compute the staging set, run the deterministic safety
 * pass, build the bundle only from scanned content, select a transport, make
 * the constrained call(s), validate, stage precisely, then create the commit
 * object. For an atomic completion the transition append follows the commit
 * object and a failed append restores both sides. Telemetry is emitted last and
 * never gates a landed commit. All I/O, time, and state are injected ports.
 */
import {
  COMMIT_MAX_OUTPUT_TOKENS,
  COMMIT_TEMPERATURE,
  type CommitEnvelopeData,
  type CommitErrorCode,
  type CommitGitPort,
  type CommitlintOutcome,
  type CommitlintPort,
  type CommitMessageDraft,
  type CommitMessageIdentity,
  type CommitMessageSource,
  type CommitSafetyPort,
  type CommitScopeSource,
  type CommitSkeleton,
  type CommitStagingPlan,
  type CommitTelemetryRecord,
  type CommitTokenSpend,
  type CommitTransport,
  type CommitTransportAvailability,
  type CommitTransportRequest,
  type StateFailure,
} from "#contracts";
import { buildCommitBundle } from "./commit-bundle.js";
import {
  renderCommitMessage,
  sanitizeCommitMessage,
  templateCommitMessage,
  validateCommitMessage,
} from "./commit-message.js";
import { classifyCommitSafety, findingClasses } from "./commit-safety.js";
import { computeStagingPlan } from "./commit-staging.js";
import { sha256Hex } from "./sha256.js";
import { type CommitTransportPorts, generateCommitMessage } from "./commit-transport.js";

/** The staging scope the act computes against. */
export type CommitActScope = {
  readonly paths: readonly string[];
  readonly source: CommitScopeSource;
};

/** One act request; every fact is resolved before the call. */
export type CommitActRequest = {
  readonly mode: "standalone" | "phase";
  readonly skeleton: CommitSkeleton;
  readonly scope: CommitActScope;
  readonly planSummary?: string;
  readonly requiresBody: boolean;
  readonly dryRun: boolean;
  readonly baselineHead: string;
  /**
   * A caller-rendered message (GH-434 F-4/F-5): the typed write and the repair
   * path hand the primitive a rendered subject and body carrying their declared
   * trailer lines. It is sanitized and validated exactly like a generated draft
   * and spends no transport tokens; absent means the delivered generation path.
   */
  readonly draft?: CommitMessageDraft;
  /**
   * A derived draft carries its identifiers verbatim: the phase's criteria are
   * `AC-<nn>` and must not be stripped as if a model had invented a tracker
   * reference (GH-436 F-8, AC-12). Absent keeps the delivered sanitizer.
   */
  readonly draftPreservesRefs?: boolean;
  /** Present when an existing transition is the durable identity (convergence). */
  readonly existingTransitionId?: string;
  /**
   * GH-543 API-4: when true the act skips its synchronous `appendTelemetry`
   * and hands the row to the queue seam, so step done can land it as an async
   * outbox intent in its second fenced state batch. Absent keeps the delivered
   * synchronous emission.
   */
  readonly deferTelemetry?: boolean;
  /**
   * GH-543 API-4: optional timing observation. `commitLintMs` is reported by
   * this act after message resolution; `stateWriteMs` is reported by the
   * composition's commit-effect batching seam. Absent keeps timing at zero.
   */
  readonly observeTiming?: (timing: CommitActTimingObservation) => void;
  /**
   * The phase record append; its failure aborts the whole act. The landed
   * commit SHA is passed so the record itself carries durable commit evidence
   * (the append follows commit-object creation, so the SHA is known here).
   */
  readonly appendTransition?: (details: {
    readonly commitSha: string;
    /**
     * The committed telemetry row of this completion, with the transition
     * identity applied when the co-built append hands it back. The callback
     * that answers `effectsHandled` lands the row as the async intent of the
     * same batch and the act appends no telemetry of its own (GH-490 API-3).
     */
    readonly telemetry: (transitionId?: string) => CommitTelemetryRecord;
  }) => Promise<
    | {
        readonly ok: true;
        readonly transitionId: string;
        readonly effectsHandled?: boolean;
        /**
         * GH-490 RFIND-23: true when the drainer's telemetry consumer owns the
         * delivered `commit.telemetry` row (the live path). The act then appends
         * no row synchronously. Absent on the offline path, where the delivered
         * row stays the durable read and the consumer skips the duplicate.
         */
        readonly telemetryDeferred?: boolean;
        readonly queued?: readonly string[];
        readonly dropped?: readonly string[];
      }
    | { readonly ok: false; readonly detail: string }
  >;
};

/** The injected seams; every one is a port, never a concrete implementation. */
/** The timing facts one commit act observes (GH-543 API-4). */
export type CommitActTimingObservation = {
  readonly commitLintMs?: number;
  readonly stateWriteMs?: number;
};

export type CommitActPorts = {
  readonly git: CommitGitPort;
  readonly safety: CommitSafetyPort;
  readonly commitlint: CommitlintPort;
  readonly transports: CommitTransportPorts;
  readonly availability: CommitTransportAvailability;
  readonly appendTelemetry: (
    record: CommitTelemetryRecord,
  ) => Promise<{ readonly ok: true } | { readonly ok: false; readonly detail: string }>;
  /** Optional millisecond clock for the commitlint duration; absent yields zero. */
  readonly nowMs?: () => number;
  /**
   * When `CommitActRequest.deferTelemetry` is true the row is handed here
   * instead of awaited through `appendTelemetry`. Absent means the deferred
   * row has no sink and the primitive reports no synchronous append.
   */
  readonly queueTelemetry?: (
    record: CommitTelemetryRecord,
  ) => { readonly ok: true } | { readonly ok: false; readonly detail: string };
  readonly nowIso: () => string;
};

/** The envelope exclusion disclosure shape (DM-2). */
export type CommitExcluded = CommitEnvelopeData["excluded"];

const excludedOf = (staging: CommitStagingPlan, noise: readonly string[]): CommitExcluded => ({
  forbiddenPaths: staging.excluded
    .filter((entry) => entry.kind === "forbidden-path")
    .map((entry) => entry.path),
  oversizedBinaries: staging.excluded
    .filter((entry) => entry.kind === "oversized-binary")
    .map((entry) => entry.path),
  untrackedNotStaged: [...staging.untrackedNotStaged],
  noiseStripped: [...noise],
  scopeDrift: [...staging.scopeDrift],
});

/** The landed/dry-run success shape the command surfaces consume. */
export type CommitActSuccess = {
  readonly kind: "landed" | "dry-run";
  /** The async effect identities the co-built seam queued or dropped. */
  readonly effects?: {
    readonly queued: readonly string[];
    readonly dropped: readonly string[];
  };
  readonly staging: CommitStagingPlan;
  readonly excluded: CommitExcluded;
  readonly message: CommitMessageDraft;
  readonly messageSource: CommitMessageSource;
  readonly transport: CommitTransport;
  readonly tokenSpend: CommitTokenSpend;
  readonly failover: readonly { readonly transport: CommitTransport; readonly reason: string }[];
  readonly commitSha?: string;
  readonly transitionId?: string;
  readonly safety: CommitEnvelopeData["safety"];
  readonly telemetry: CommitEnvelopeData["telemetry"];
};

/** A completion with no stageable pending work: the transition lands alone. */
export type CommitActNoPending = {
  readonly kind: "no-pending-work";
  readonly staging: CommitStagingPlan;
  readonly excluded: CommitExcluded;
};

/** A classified act failure; nothing has landed on the clean-abort path. */
export type CommitActFailure = {
  readonly kind: "failure";
  readonly code: CommitErrorCode;
  readonly detail?: string;
  readonly findings?: readonly string[];
  readonly excluded?: CommitExcluded;
  /** The underlying classified state failure when a state batch refused. */
  readonly stateFailure?: StateFailure;
};

export type CommitActOutcome = CommitActSuccess | CommitActNoPending | CommitActFailure;

const zeroSpend = (): CommitTokenSpend => ({ inputTokens: 0, outputTokens: 0 });

const addSpend = (left: CommitTokenSpend, right: CommitTokenSpend): CommitTokenSpend => ({
  inputTokens: left.inputTokens + right.inputTokens,
  outputTokens: left.outputTokens + right.outputTokens,
});

const distinctAreas = (staging: CommitStagingPlan): number =>
  new Set(staging.include.map((entry) => entry.path.split("/")[0] ?? entry.path)).size;

/**
 * The deterministic message identity for the legacy template path (GH-521
 * API-5). The legacy fallback has no `delivery.message.context.v1`; the hash is
 * taken over the canonical JSON of the commit facts it does render from, and the
 * template id names that fallback so a landed record stays traceable.
 */
const templateMessageIdentity = (request: CommitActRequest): CommitMessageIdentity => {
  const canonical = JSON.stringify({
    schema: "delivery.message.context.v1",
    change: { ref: request.skeleton.ref },
    operation: { kind: "commit.template" },
    payload: {
      skeleton: request.skeleton,
      scope: { paths: [...request.scope.paths].sort(), source: request.scope.source },
      ...(request.planSummary === undefined ? {} : { planSummary: request.planSummary }),
    },
  });
  return {
    templateId: "commit.template",
    templateVersion: "1",
    contextHash: sha256Hex(canonical),
  };
};

/**
 * A message rendered from a delivery context carries its own type and area
 * scope while the change ref lives in the Refs trailer; the commit primitive's
 * legacy type/scope comparison validates that header against the skeleton it
 * would have generated, not the rendered context. Keep the skeleton's ref and
 * phase identity for the ref rule, and compare the rendered header to itself.
 */
const renderedSkeletonOf = (
  skeleton: CommitActRequest["skeleton"],
  message: CommitMessageDraft,
): CommitActRequest["skeleton"] => {
  const header = /^([a-z]+)\(([^)]+)\): /u.exec(message.subject);
  if (header === null) return skeleton;
  return {
    ...skeleton,
    type: header[1] as CommitActRequest["skeleton"]["type"],
    scope: header[2] as string,
  };
};

/**
 * Resolve the message through at most two model calls, then the template.
 * A template that still violates repo commitlint is `commit.commitlint-failed`.
 */
const resolveMessage = async (
  request: CommitActRequest,
  ports: CommitActPorts,
  bundle: ReturnType<typeof buildCommitBundle>["bundle"],
  staging: CommitStagingPlan,
  topPath: string | undefined,
  checkCommitlint: (message: CommitMessageDraft) => Promise<CommitlintOutcome>,
): Promise<
  | {
      readonly ok: true;
      readonly message: CommitMessageDraft;
      readonly source: CommitMessageSource;
      readonly transport: CommitTransport;
      readonly tokenSpend: CommitTokenSpend;
      readonly failover: readonly {
        readonly transport: CommitTransport;
        readonly reason: string;
      }[];
    }
  | {
      readonly ok: false;
      readonly code: "commit.commitlint-failed";
      readonly detail: string;
    }
> => {
  const requiresBody = request.requiresBody || distinctAreas(staging) > 1;
  if (request.draft !== undefined) {
    const sanitized = sanitizeCommitMessage(request.draft, request.skeleton);
    const message: CommitMessageDraft =
      request.draft.message === undefined
        ? sanitized
        : { ...sanitized, message: request.draft.message };
    const lint = await checkCommitlint(message);
    const validationSkeleton =
      message.message === undefined
        ? request.skeleton
        : renderedSkeletonOf(request.skeleton, message);
    const validation = validateCommitMessage({
      draft: message,
      skeleton: validationSkeleton,
      requiresBody: false,
      commitlint: lint,
    });
    if (!validation.valid) {
      return {
        ok: false,
        code: "commit.commitlint-failed",
        detail: validation.errors.join("; "),
      };
    }
    return {
      ok: true,
      message,
      source: "template",
      transport: "none",
      tokenSpend: zeroSpend(),
      failover: [],
    };
  }
  let spend = zeroSpend();
  let failover: { transport: CommitTransport; reason: string }[] = [];
  let feedback: readonly string[] = [];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const transportRequest: CommitTransportRequest = {
      skeleton: request.skeleton,
      bundle,
      temperature: COMMIT_TEMPERATURE,
      maxOutputTokens: COMMIT_MAX_OUTPUT_TOKENS,
      schemaId: "delivery.commit.message.v1",
      ...(feedback.length === 0 ? {} : { validationErrors: feedback }),
    };
    const generated = await generateCommitMessage({
      request: transportRequest,
      ports: ports.transports,
      availability: ports.availability,
    });
    failover = [...generated.failover];
    if (generated.source === "template") break;
    spend = addSpend(spend, generated.tokenSpend);
    const sanitized = sanitizeCommitMessage(generated.message, request.skeleton);
    const lint = await checkCommitlint(sanitized);
    const validation = validateCommitMessage({
      draft: sanitized,
      skeleton: request.skeleton,
      requiresBody,
      commitlint: lint,
    });
    if (validation.valid) {
      return {
        ok: true,
        message: sanitized,
        source: "model",
        transport: generated.transport,
        tokenSpend: spend,
        failover,
      };
    }
    feedback = validation.errors;
  }

  const template = templateCommitMessage({
    skeleton: request.skeleton,
    ...(request.planSummary === undefined ? {} : { planSummary: request.planSummary }),
    ...(topPath === undefined ? {} : { topPath }),
  });
  const lint = await checkCommitlint(template);
  const templateValidation = validateCommitMessage({
    draft: template,
    skeleton: request.skeleton,
    requiresBody: false,
    commitlint: lint,
  });
  if (!templateValidation.valid) {
    return {
      ok: false,
      code: "commit.commitlint-failed",
      detail: templateValidation.errors.join("; "),
    };
  }
  return {
    ok: true,
    message: { ...template, message: templateMessageIdentity(request) },
    source: "template",
    transport: "none",
    tokenSpend: spend,
    failover,
  };
};

/** Execute the single shared commit act. */
export const runCommitAct = async (
  request: CommitActRequest,
  ports: CommitActPorts,
): Promise<CommitActOutcome> => {
  const tree = await ports.git.readTree();
  const staging = computeStagingPlan({
    files: tree.files,
    scopePaths: request.scope.paths,
    scopeSource: request.scope.source,
  });

  if (staging.include.length === 0) {
    if (request.mode === "phase") {
      return { kind: "no-pending-work", staging, excluded: excludedOf(staging, []) };
    }
    return {
      kind: "failure",
      code: "commit.staging-blocked-untracked",
      excluded: excludedOf(staging, []),
    };
  }

  const safetyOutcome = await ports.safety.scan(
    staging.include.map((entry) => ({ path: entry.path })),
  );
  const safety = classifyCommitSafety(safetyOutcome);
  if (!safety.ok) {
    if (safety.code === "commit.safety.scan-unavailable") {
      return { kind: "failure", code: safety.code, detail: safety.detail };
    }
    return {
      kind: "failure",
      code: safety.code,
      findings: findingClasses(safety.findings),
    };
  }

  const bundleResult = buildCommitBundle({
    skeleton: request.skeleton,
    ...(request.planSummary === undefined ? {} : { planSummary: request.planSummary }),
    files: tree.files,
    staging,
    lastCommitSubjects: tree.lastCommitSubjects,
  });
  const excluded = excludedOf(staging, bundleResult.noiseStripped);
  const topPath = staging.include[0]?.path;
  let commitLintMs = 0;
  const checkCommitlint = async (
    message: CommitMessageDraft,
  ): Promise<CommitlintOutcome> => {
    const startedAt = ports.nowMs?.();
    const lint = await ports.commitlint.check(message);
    if (startedAt !== undefined && lint.status !== "absent") {
      const finishedAt = ports.nowMs?.();
      if (finishedAt !== undefined) {
        const elapsed = finishedAt - startedAt;
        if (Number.isFinite(elapsed) && elapsed > 0) commitLintMs += Math.trunc(elapsed);
      }
    }
    return lint;
  };
  const resolved = await resolveMessage(
    request,
    ports,
    bundleResult.bundle,
    staging,
    topPath,
    checkCommitlint,
  );
  request.observeTiming?.({ commitLintMs });
  if (!resolved.ok) {
    return { kind: "failure", code: resolved.code, detail: resolved.detail, excluded };
  }

  const successBase = {
    staging,
    excluded,
    message: resolved.message,
    messageSource: resolved.source,
    transport: resolved.transport,
    tokenSpend: resolved.tokenSpend,
    failover: resolved.failover,
    safety: { completed: true, findings: findingClasses(safety.findings) },
  } as const;

  if (request.dryRun) {
    return {
      kind: "dry-run",
      ...successBase,
      telemetry: { emitted: false },
    };
  }

  const staged = await ports.git.stage(staging.include.map((entry) => entry.path));
  if (!staged) {
    return { kind: "failure", code: "commit.atomic-abort", detail: "staging failed", excluded };
  }
  const committed = await ports.git.commit(resolved.message);
  if (!committed.ok) {
    await ports.git.resetTo(request.baselineHead);
    return { kind: "failure", code: "commit.atomic-abort", detail: committed.detail, excluded };
  }

  const telemetryOf = (transitionId?: string): CommitTelemetryRecord => ({
    schemaId: "delivery.commit.telemetry.v1",
    changeRef: request.skeleton.ref,
    ...(request.mode === "phase" && request.skeleton.phaseId !== undefined
      ? { phaseId: request.skeleton.phaseId }
      : {}),
    commitSha: committed.sha,
    messageSource: resolved.source,
    transport: resolved.transport,
    tokenSpend: resolved.tokenSpend,
    landedAt: ports.nowIso(),
    ...(transitionId === undefined ? {} : { transitionId }),
    ...(resolved.failover.length === 0 ? {} : { failover: resolved.failover }),
    ...(resolved.message.message === undefined ? {} : { message: resolved.message.message }),
  });

  let transitionId = request.existingTransitionId;
  let effects: CommitActSuccess["effects"];
  let effectsHandled = false;
  let telemetryDeferred = false;
  if (request.appendTransition !== undefined) {
    const appended = await request.appendTransition({
      commitSha: committed.sha,
      telemetry: telemetryOf,
    });
    if (!appended.ok) {
      await ports.git.resetTo(request.baselineHead);
      return { kind: "failure", code: "commit.atomic-abort", detail: appended.detail, excluded };
    }
    transitionId = appended.transitionId;
    effectsHandled = appended.effectsHandled === true;
    telemetryDeferred = appended.telemetryDeferred === true;
    if (effectsHandled) {
      effects = {
        queued: [...(appended.queued ?? [])],
        dropped: [...(appended.dropped ?? [])],
      };
    }
  }

  // GH-490 DEC-08 (revision 75, RFIND-23): on the live path the co-built seam
  // already queued the intent, and the drainer's telemetry consumer writes the
  // delivered commit.telemetry row on apply, so the primitive appends no row
  // synchronously and pays no second flush. With no live service the delivered
  // row stays the durable read the delivered suites fold; the queued intent is
  // then a no-op for the idempotent consumer (same transition identity), so no
  // duplicate appears when a service later drains it.
  const telemetryRecord = telemetryOf(transitionId);
  const emitted: { readonly ok: true } | { readonly ok: false; readonly detail: string } =
    telemetryDeferred
      ? { ok: true }
      : request.deferTelemetry === true
        ? (ports.queueTelemetry?.(telemetryRecord) ?? { ok: true })
        : await ports.appendTelemetry(telemetryRecord);
  return {
    kind: "landed",
    ...successBase,
    commitSha: committed.sha,
    ...(transitionId === undefined ? {} : { transitionId }),
    ...(effectsHandled && effects !== undefined ? { effects } : {}),
    telemetry: emitted.ok ? { emitted: true } : { emitted: false, detail: emitted.detail },
  };
};

/** Render the git message from an act result's message (thin, deterministic). */
export const messageText = (message: CommitMessageDraft): string => renderCommitMessage(message);
