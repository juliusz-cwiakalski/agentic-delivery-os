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
import { globToRegExp, normalizeRepoPath } from "./plan-paths.js";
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

/**
 * The commit path fence (GH-439 PH-03; AC-08, DEC-07): one candidate path's
 * compiled declaration facts. Pure data; the injected read supplies the
 * same-repository live-lock and compiled-scope facts before staging.
 */
export type CommitPathFencePath = {
  readonly path: string;
  readonly access: "read" | "write";
  readonly lockClass: "hard" | "soft";
};

/** One same-repository live lane's compiled declared paths (own lane excluded). */
export type CommitLiveLockFence = {
  readonly ref: string;
  readonly repository?: string;
  readonly paths: readonly CommitPathFencePath[];
};

/** The injected same-repository live-lock and compiled-scope fence facts. */
export type CommitPathFenceFacts = {
  readonly repository?: string;
  /** The committing change's compiled scope paths; absent keeps scope-path fallback. */
  readonly compiled?: readonly CommitPathFencePath[];
  /** Declared scope entries distinguishing an undeclared path from an out-of-scope one. */
  readonly declared?: readonly string[];
  /** Same-repository live lanes' compiled paths, excluding the change's own lane. */
  readonly liveLocks?: readonly CommitLiveLockFence[];
};

/** The input each candidate staging check hands the fence reader. */
export type CommitPathFenceInput = {
  readonly changeRef: string;
  readonly candidatePaths: readonly string[];
  readonly declaredPaths: readonly string[];
};

/** One out-of-scope scope finding recorded on a commit outcome. */
export type CommitScopeFinding = {
  readonly code: "change.paths.out-of-scope";
  readonly path: string;
  readonly detail: string;
};

/** One never-gating undeclared-path warning recorded on a commit outcome. */
export type CommitPathWarning = {
  readonly kind: "change.paths.undeclared";
  readonly path: string;
  readonly detail: string;
};

/** One non-gating soft overlap recorded on a commit outcome. */
export type CommitSoftOverlap = {
  readonly ref: string;
  readonly paths: readonly string[];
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
  /**
   * GH-439 PH-03: the same-repository live-lock and compiled-scope read the
   * fence consults over candidate staging paths before any safety scan,
   * staging or commit. Absent leaves the fence uncomposed.
   */
  readonly readPathFence?: (
    input: CommitPathFenceInput,
  ) => Promise<CommitPathFenceFacts | undefined> | CommitPathFenceFacts | undefined;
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
  /** Non-gating same-repository soft overlaps recorded by the path fence. */
  readonly softOverlaps?: readonly CommitSoftOverlap[];
  /** Out-of-scope staged or diff paths recorded as scope findings. */
  readonly scopeFindings?: readonly CommitScopeFinding[];
  /** Undeclared paths inside a declared folder or glob; never gates. */
  readonly warnings?: readonly CommitPathWarning[];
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

const FENCE_DETAIL_MAX_CHARS = 320;
const HARD_LOCK_MAX_ENTRIES = 5;

const compareFenceText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const boundedFenceDetail = (detail: string): string =>
  detail.length <= FENCE_DETAIL_MAX_CHARS
    ? detail
    : `${detail.slice(0, FENCE_DETAIL_MAX_CHARS - 1)}…`;

const fencePathCovers = (declared: string, target: string): boolean => {
  const normalizedDeclared = normalizeRepoPath(declared);
  const normalizedTarget = normalizeRepoPath(target);
  if (normalizedDeclared.length === 0 || normalizedTarget.length === 0) return false;
  if (normalizedDeclared === normalizedTarget) return true;
  if (normalizedDeclared.includes("*") || normalizedDeclared.includes("?")) {
    return globToRegExp(normalizedDeclared).test(normalizedTarget);
  }
  return normalizedTarget.startsWith(`${normalizedDeclared}/`);
};

const hardLockDetail = (matches: readonly { ref: string; path: string }[]): string => {
  const unique = [
    ...new Map(matches.map((entry) => [`${entry.ref}\u0000${entry.path}`, entry])).values(),
  ].sort(
    (left, right) =>
      compareFenceText(left.ref, right.ref) || compareFenceText(left.path, right.path),
  );
  const shown = unique
    .slice(0, HARD_LOCK_MAX_ENTRIES)
    .map((entry) => `${entry.ref} holds ${entry.path}`);
  const remaining = unique.length - shown.length;
  const suffix = remaining > 0 ? `; +${String(remaining)} more` : "";
  return boundedFenceDetail(
    `path hard-locked by live lane${unique.length === 1 ? "" : "s"}: ${shown.join("; ")}${suffix}`,
  );
};

type CommitPathFenceEvaluation = {
  readonly hardDetail?: string;
  readonly softOverlaps: readonly CommitSoftOverlap[];
  readonly scopeFindings: readonly CommitScopeFinding[];
  readonly warnings: readonly CommitPathWarning[];
};

const evaluateCommitPathFence = (
  request: CommitActRequest,
  candidatePaths: readonly string[],
  facts: CommitPathFenceFacts | undefined,
): CommitPathFenceEvaluation => {
  if (facts === undefined) return { softOverlaps: [], scopeFindings: [], warnings: [] };
  const declared = new Set<string>();
  for (const path of request.scope.paths) declared.add(normalizeRepoPath(path));
  for (const path of facts.declared ?? []) declared.add(normalizeRepoPath(path));
  for (const entry of facts.compiled ?? []) declared.add(normalizeRepoPath(entry.path));
  const declaredPaths = [...declared].filter((path) => path.length > 0).sort(compareFenceText);

  const candidates = candidatePaths.map((path) => {
    const normalized = normalizeRepoPath(path);
    const compiled = (facts.compiled ?? []).find((entry) =>
      fencePathCovers(entry.path, normalized),
    );
    return { path: normalized, lockClass: compiled?.lockClass };
  });

  const hardMatches: { ref: string; path: string }[] = [];
  const softByRef = new Map<string, Set<string>>();
  for (const holder of facts.liveLocks ?? []) {
    if (holder.ref === request.skeleton.ref) continue;
    if (
      facts.repository !== undefined &&
      holder.repository !== undefined &&
      holder.repository !== facts.repository
    ) {
      continue;
    }
    for (const candidate of candidates) {
      const matching = holder.paths.filter((entry) => fencePathCovers(entry.path, candidate.path));
      if (matching.length === 0) continue;
      const hard =
        matching.some((entry) => entry.lockClass === "hard") || candidate.lockClass === "hard";
      if (hard) {
        hardMatches.push({ ref: holder.ref, path: candidate.path });
        continue;
      }
      const paths = softByRef.get(holder.ref) ?? new Set<string>();
      paths.add(candidate.path);
      softByRef.set(holder.ref, paths);
    }
  }
  if (hardMatches.length > 0) {
    return {
      hardDetail: hardLockDetail(hardMatches),
      softOverlaps: [],
      scopeFindings: [],
      warnings: [],
    };
  }

  const softOverlaps = [...softByRef.entries()]
    .sort(([left], [right]) => compareFenceText(left, right))
    .map(([ref, paths]) => ({ ref, paths: [...paths].sort(compareFenceText) }));

  const scopeFindings: CommitScopeFinding[] = [];
  const warnings: CommitPathWarning[] = [];
  for (const candidate of candidates) {
    if (declaredPaths.some((entry) => entry === candidate.path)) continue;
    if (declaredPaths.some((entry) => fencePathCovers(entry, candidate.path))) {
      warnings.push({
        kind: "change.paths.undeclared",
        path: candidate.path,
        detail: boundedFenceDetail(
          `the commit touches ${candidate.path} inside the declared scope but not by exact name`,
        ),
      });
      continue;
    }
    scopeFindings.push({
      code: "change.paths.out-of-scope",
      path: candidate.path,
      detail: boundedFenceDetail(
        `the commit touches ${candidate.path} outside every compiled declared path`,
      ),
    });
  }
  return { softOverlaps, scopeFindings, warnings };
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

  // GH-439 PH-03 (AC-08): the path fence runs over candidate staging paths
  // before any safety scan, staging or commit. A hard-locked candidate refuses
  // with zero staged or committed work; soft overlap and scope findings ride
  // the success outcome as additive non-gating metadata.
  const candidatePaths = staging.include.map((entry) => entry.path);
  const fenceFacts =
    ports.readPathFence === undefined
      ? undefined
      : await ports.readPathFence({
          changeRef: request.skeleton.ref,
          candidatePaths,
          declaredPaths: request.scope.paths,
        });
  const fence = evaluateCommitPathFence(request, candidatePaths, fenceFacts);
  if (fence.hardDetail !== undefined) {
    return {
      kind: "failure",
      code: "commit.path.hard-locked",
      detail: fence.hardDetail,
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
  const checkCommitlint = async (message: CommitMessageDraft): Promise<CommitlintOutcome> => {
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
    ...(fence.softOverlaps.length === 0 ? {} : { softOverlaps: fence.softOverlaps }),
    ...(fence.scopeFindings.length === 0 ? {} : { scopeFindings: fence.scopeFindings }),
    ...(fence.warnings.length === 0 ? {} : { warnings: fence.warnings }),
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
