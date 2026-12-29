/**
 * The opencode delivery adapter (GH-233 F-3, AC-F3-1, DEC-10).
 *
 * Spawns with machine-readable output, delivers the prompt as data, maps the
 * session id to the work item as the tree root, resumes the existing session
 * with the steering payload verbatim, lists sessions read-only, sources the
 * declared liveness kinds, and normalizes every outcome into the neutral
 * evidence shape. It never classifies with its own logic: the classifier is the
 * shared bound reference injected by composition.
 */
import {
  DEFAULT_HARNESS_MODE,
  ECONOMICS_SOURCED_SIGNAL_KINDS,
  type EconomicsSourcedSignalReading,
  HARNESS_LIFECYCLE_CAPABILITIES,
  HARNESS_LIVENESS_KINDS,
  HARNESS_MAX_SESSIONS,
  HARNESS_OPERATIONS,
  SUPPORTED_HARNESS_MODES,
  type HarnessCapabilityDeclaration,
  type HarnessClassifier,
  type HarnessEnvironmentBuilder,
  type HarnessEvidence,
  type HarnessFailure,
  type HarnessInstance,
  type HarnessKind,
  type HarnessListInput,
  type HarnessLivenessAssembler,
  type HarnessLivenessKind,
  type HarnessLivenessSourcedReading,
  type HarnessMode,
  type HarnessModeOrigin,
  type HarnessResult,
  type HarnessResumeInput,
  type HarnessSeatBinding,
  type HarnessSessionHandle,
  type HarnessSessionPort,
  type HarnessSpawnInput,
  type HarnessSpawnRunner,
  type HarnessSpawnRunnerResult,
  type HarnessSpawnStarter,
  type HarnessSpawnStream,
  type HarnessSpawnStreamOptions,
  type HarnessStreamContext,
  type HarnessStreamKind,
  type HarnessStreamSink,
  type HarnessStreamSinkContext,
  type HarnessStreamSinkFactory,
  type HarnessTerminateInput,
  type HarnessTerminateResult,
  type HarnessVersionVerdict,
  type HarnessVersionWarning,
  type TelemetryIngestSink,
} from "@delivery-os/core/contracts";

/** The opencode capability declaration (F-1, DM-4). */
export const OPENCODE_CAPABILITIES: HarnessCapabilityDeclaration = {
  supportedOperations: [...HARNESS_OPERATIONS],
  lifecycleCapabilities: [...HARNESS_LIFECYCLE_CAPABILITIES],
  livenessSources: ["session-traffic", "process"],
  declaredGaps: [{ capability: "worktree-activity", reason: "provider-unsupported" }],
  sourcedSignalSources: ["heartbeat-age", "token-delta"],
};

/** Build the configured opencode instance (injected observed version). */
export const createOpencodeInstance = (input: {
  readonly kind: HarnessKind;
  readonly observedVersion: string | null;
  readonly versionWarning?: HarnessVersionWarning;
}): HarnessInstance => ({
  kind: input.kind,
  observedVersion: input.observedVersion,
  ...(input.versionWarning === undefined ? {} : { versionWarning: input.versionWarning }),
  capabilities: OPENCODE_CAPABILITIES,
});

export type OpencodeHarnessOptions = {
  readonly command: string;
  readonly runner: HarnessSpawnRunner;
  /** The streaming spawn seam (GH-275 DEC-1); required so a spawn is never completion-gated. */
  readonly starter: HarnessSpawnStarter;
  readonly buildEnvironment: HarnessEnvironmentBuilder;
  readonly classify: HarnessClassifier;
  readonly assembleLiveness: HarnessLivenessAssembler;
  readonly now: () => string;
  /** The one-shot listing timeout; never applied to a spawn or resume stream. */
  readonly timeoutMs?: number;
  /** The handle-acquisition bound; defaults to 60_000 ms. */
  readonly handleTimeoutMs?: number;
  /** An optional whole-session bound; absent or 0 means unbounded. */
  readonly sessionTimeoutMs?: number;
  readonly spawnArgs?: readonly string[];
  readonly resumeArgs?: readonly string[];
  readonly listArgs?: readonly string[];
  readonly livenessFacts?: readonly HarnessLivenessSourcedReading[];
  /** Injected sourced-signal facts (GH-235 D-3); read-only, never re-queried. */
  readonly sourcedSignals?: readonly EconomicsSourcedSignalReading[];
  readonly capabilities?: HarnessCapabilityDeclaration;
  /**
   * The per-session telemetry ingest seam (GH-291 F-1, NFR-5).
   *
   * Built once per spawn from the delivery's work-item ref. Ingest observes the
   * decoded frames beside the delivered drain; an absent sink keeps the
   * delivered stream behavior exactly. Ingest never blocks the drain, and an
   * ingest failure never changes the delivery's outcome.
   */
  readonly telemetrySinkFor?: (input: {
    readonly workItemRef: string;
  }) => TelemetryIngestSink | undefined;
  /**
   * The per-stream stdout artifact sink factory (GH-354 API-8, TDR-0058 DR-3).
   *
   * Built once per stream — spawn, resume, or deliver — and BEFORE that stream's
   * first yielded value, so the acquisition-settling line and every line the
   * event decoder skips are captured. It receives every raw value, unlike
   * `telemetrySinkFor`, which sees decoded frames only. An absent factory keeps
   * the delivered stream behaviour exactly, and a one-shot adapter has no stream
   * so it never builds one.
   */
  readonly streamSinkFor?: HarnessStreamSinkFactory;
  /**
   * The optional per-stream file-backed output destination factory (GH-417
   * API-6). It receives the same stream identity as the artifact sink, and the
   * returned paths become the host starter's child stdout/stderr descriptors.
   */
  readonly streamOutputFor?: (context: HarnessStreamSinkContext) =>
    | {
        readonly stdoutPath?: string;
        readonly stderrPath?: string;
      }
    | undefined;
  /**
   * The injected terminate-grace wait (GH-347 API-5, DEC-4): the composition
   * binds the one dispatch delay with reason `terminate-grace`, so production
   * and the offline battery share the declared grace without a wall clock in
   * the engine.
   */
  readonly terminateWait?: (ms: number) => Promise<void>;
  /**
   * The injected process-tree seam for the terminate contract (GH-347 AC-F5-5,
   * TDR-0051 DC-2/DC-3). The composition binds the real seam; a test injects a
   * faithful model so TERM-before-KILL, the declared grace, and "0 unrelated
   * runtimes signalled" are observable without a kernel. Absent means no
   * signalling capability is available, and the adapter reports that honestly.
   *
   * GH-495 DEC-04: the listing reports each entry's process group when the host
   * table exposes it, and the composition binds the exact-pid and group signal
   * primitives so the park stop is decided by the group's contents.
   */
  readonly terminateTree?: {
    readonly list: () => readonly {
      readonly pid: number;
      readonly argv: readonly string[];
      /** The process group the entry belongs to; absent when the host cannot read it. */
      readonly pgid?: number;
    }[];
    /** Signal a matched runtime's own tree (the group it leads), then the runtime. */
    readonly signalTree: (pid: number, signal: "SIGTERM" | "SIGKILL") => boolean;
    /** Signal only the exact pid (GH-495). Absent falls back to `signalTree`. */
    readonly signalPid?: (pid: number, signal: "SIGTERM" | "SIGKILL") => boolean;
    /**
     * Signal the group the pid leads, with the direct-pid fallback (GH-495).
     * Absent falls back to `signalTree`.
     */
    readonly signalGroup?: (pid: number, signal: "SIGTERM" | "SIGKILL") => boolean;
  };
  /**
   * The evaluated supported-window verdict and the normalized version the
   * resolution produced (GH-335 F-1). The production composition always supplies
   * both; an adapter constructed without them is a delivered test double, never
   * a production path, and keeps its delivered spawn behaviour.
   */
  readonly versionVerdict?: HarnessVersionVerdict;
  readonly observedVersion?: string | null;
  /** The resolved integration mode and its origin (GH-335 F-2, TDR-0042). */
  readonly mode?: HarnessMode;
  readonly modeOrigin?: HarnessModeOrigin;
  /**
   * The evaluated gate, read at each spawn/attach (GH-335 F-1).
   *
   * The composition supplies this when the dispatch admission resolved the
   * facts for the run, so the adapter can never fall back to "inside" on a
   * refused run. The coordinator and engine lanes supply none and keep their
   * delivered behaviour.
   */
  readonly versionGate?: () => {
    readonly verdict: HarnessVersionVerdict;
    readonly observedVersion: string | null;
    readonly mode: HarnessMode;
  };
  /**
   * The injected pure binding seams (GH-335 F-3, TDR-0040).
   *
   * The adapter maps the caller-supplied agent identity and the resolved
   * single-seat binding onto the honoured surface; the rules themselves are the
   * core domain's and are injected by composition, so no second copy of the
   * mapping, the expressibility predicate, or the identity check lives here.
   */
  readonly bindingSeams?: OpencodeBindingSeams;
};

/** The injected pure binding seams the composition supplies. */
export type OpencodeBindingSeams = {
  readonly identityViolation: (agent?: string) => OpencodeIdentityViolation | undefined;
  readonly expressibility: (binding: HarnessSeatBinding) => OpencodeExpressibility;
  readonly invocationArgs: (binding: HarnessSeatBinding) => readonly string[];
  readonly environmentRecords: (binding: HarnessSeatBinding) => Readonly<Record<string, string>>;
};

export type OpencodeIdentityViolation = {
  readonly code: "config.value.invalid";
  readonly field: string;
  readonly summary: string;
};

export type OpencodeExpressibility =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "harness.profile.model-unrepresentable";
      readonly seat: string;
      readonly summary: string;
    };

const DEFAULT_TIMEOUT_MS = 300_000;
const DEFAULT_HANDLE_TIMEOUT_MS = 60_000;

/** One entry of the host process table (the exact-identity reap's only input). */
type ProcessTableEntry = {
  readonly pid: number;
  readonly argv: readonly string[];
  /** The process group the entry belongs to; absent when the host cannot read it. */
  readonly pgid?: number;
};

const MANAGED_SERVICE_VERBS: ReadonlySet<string> = new Set(["start", "restart", "status", "stop"]);

/**
 * True when argv declares the managed-service surface (`service` with
 * `start|restart|status|stop`) or the `api` server subcommand (GH-495 DEC-04).
 * `--standalone`, `run`, `--server <url>`, `session`, `--format`, `--session`
 * and the `ticket-<REF>` title are session/client surfaces and never match.
 */
const isServerShapedArgv = (argv: readonly string[]): boolean => {
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "api") return true;
    if (
      argument === "service" &&
      index + 1 < argv.length &&
      MANAGED_SERVICE_VERBS.has(argv[index + 1] ?? "")
    ) {
      return true;
    }
  }
  return false;
};

/** One exact-identity target with the group facts the signal seam decides on. */
type TerminateTarget = {
  readonly pid: number;
  readonly pgid?: number;
  readonly groupHoldsServer: boolean;
  readonly groupPeers: readonly number[];
};

/**
 * The exact-identity reap targets: this lane's session id or its title only,
 * never a server-shaped process (GH-495 DEC-04). Each target reports its
 * process group and whether that group holds a server-shaped process, so the
 * composition can decide the signal by the group's contents.
 *
 * `matched` reports whether ANY process carried the identity, including a
 * server-shaped one: a server-only match is evidence that this lane's session
 * was reaped or is already gone, while no server-shaped pid is ever a target
 * (GH-495 RFIND-14).
 */
const exactIdentityTargets = (input: {
  readonly table: readonly ProcessTableEntry[];
  readonly sessionId: string;
  readonly title: string;
}): { readonly targets: readonly TerminateTarget[]; readonly matched: boolean } => {
  const identities = [input.sessionId, input.title];
  const matches = input.table.filter((entry) =>
    entry.argv.some((argument) => identities.includes(argument)),
  );
  const targets = matches
    .filter((entry) => !isServerShapedArgv(entry.argv))
    .map((entry) => {
      const pgid = entry.pgid;
      const group = pgid === undefined ? [] : input.table.filter((member) => member.pgid === pgid);
      return {
        pid: entry.pid,
        ...(pgid === undefined ? {} : { pgid }),
        groupHoldsServer: group.some((member) => isServerShapedArgv(member.argv)),
        groupPeers: group
          .filter((member) => member.pid !== entry.pid && !isServerShapedArgv(member.argv))
          .map((member) => member.pid),
      };
    });
  return { targets, matched: matches.length > 0 };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const failure = (
  code: HarnessFailure["code"],
  input: { summary?: string; status?: number; field?: string },
): HarnessResult<never> => ({
  ok: false,
  error: {
    kind: "harness",
    code,
    ...(input.summary === undefined ? {} : { summary: input.summary }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.field === undefined ? {} : { field: input.field }),
  },
});

/**
 * The session identifier precedence (GH-275 DEC-4): the real CLI's top-level
 * `sessionID` first, then the previously accepted fallback shapes. An
 * empty-string identifier is not an identifier.
 */
const sessionIdOf = (value: Record<string, unknown>): string | undefined => {
  if (typeof value.sessionID === "string" && value.sessionID.length > 0) return value.sessionID;
  const session = isRecord(value.session) ? value.session : undefined;
  if (session !== undefined && typeof session.id === "string" && session.id.length > 0) {
    return session.id;
  }
  if (typeof value.sessionId === "string" && value.sessionId.length > 0) return value.sessionId;
  if (typeof value.id === "string" && value.id.length > 0) return value.id;
  return undefined;
};

/** Parse one JSONL line independently; blank, non-JSON, and non-object lines are skipped. */
const decodeLine = (line: string): Record<string, unknown> | undefined => {
  const withoutCr = line.endsWith("\r") ? line.slice(0, -1) : line;
  if (withoutCr.trim().length === 0) return undefined;
  try {
    const decoded: unknown = JSON.parse(withoutCr);
    return isRecord(decoded) ? decoded : undefined;
  } catch {
    return undefined;
  }
};

/** The delivered legacy-envelope evidence mapping (unchanged). */
const evidenceOf = (parsed: Record<string, unknown>): HarnessEvidence => {
  const result = isRecord(parsed.result) ? parsed.result : {};
  const completion = result.completion;
  return {
    completionMarker: completion === "complete" || result.completed === true,
    exitStatus: null,
    timedOut: false,
    spawnRefused: result.refused === true,
    failureReported: result.failure === true || result.status === "failed",
    toolFailure: result.toolFailure === true,
  };
};

/**
 * A decoded line is a legacy single-document envelope when it carries a
 * `result` object, or one of the accepted identifier-only shapes without the
 * real CLI's top-level `sessionID` (GH-275 F-4/DEC-5).
 */
const isLegacyEnvelope = (parsed: Record<string, unknown>): boolean => {
  if (isRecord(parsed.result)) return true;
  return typeof parsed.sessionID !== "string" && sessionIdOf(parsed) !== undefined;
};

/** The stream facts accumulated while acquiring and draining the stdout stream. */
type StreamFacts = {
  legacyEnvelope: Record<string, unknown> | undefined;
  finalStepReason: string | undefined;
  toolFailure: boolean;
  failureReported: boolean;
};

const emptyFacts = (): StreamFacts => ({
  legacyEnvelope: undefined,
  finalStepReason: undefined,
  toolFailure: false,
  failureReported: false,
});

/** Accumulate the terminal evidence facts from one decoded line. */
const accumulate = (facts: StreamFacts, parsed: Record<string, unknown>): void => {
  if (facts.legacyEnvelope === undefined && isLegacyEnvelope(parsed)) {
    facts.legacyEnvelope = parsed;
  }
  if (parsed.type === "step_finish") {
    const part = isRecord(parsed.part) ? parsed.part : {};
    facts.finalStepReason = typeof part.reason === "string" ? part.reason : undefined;
  }
  if (parsed.type === "tool_use") {
    const part = isRecord(parsed.part) ? parsed.part : {};
    const state = isRecord(part.state) ? part.state : {};
    if (state.status === "error") facts.toolFailure = true;
  }
  if (parsed.type === "error") facts.failureReported = true;
};

/** Derive completion-scoped evidence from the accumulated facts and host result. */
const evidenceFrom = (facts: StreamFacts, result: HarnessSpawnRunnerResult): HarnessEvidence => {
  if (facts.legacyEnvelope !== undefined) {
    return {
      ...evidenceOf(facts.legacyEnvelope),
      exitStatus: result.status,
      timedOut: result.timedOut,
    };
  }
  return {
    completionMarker: facts.finalStepReason === "stop" && result.status === 0 && !result.timedOut,
    exitStatus: result.status,
    timedOut: result.timedOut,
    spawnRefused: false,
    failureReported: facts.failureReported,
    toolFailure: facts.toolFailure,
  };
};

type AcquisitionOutcome =
  | {
      readonly kind: "acquired";
      readonly sessionId: string;
      readonly completion: Promise<HarnessEvidence>;
    }
  | { readonly kind: "mismatch" }
  | { readonly kind: "absent"; readonly result: HarnessSpawnRunnerResult };

/**
 * Decode the stream and acquire the first identified session line (GH-275 F-1,
 * F-2, DEC-4). On acquisition it returns immediately with a completion promise
 * that keeps draining the stream and resolves only when the process closes.
 *
 * The optional ingest sink observes every decoded frame beside the drain and
 * once at stream close. Its work is non-gating: a throwing sink is swallowed so
 * handle acquisition, drain, and completion evidence stay exactly delivered.
 */
const acquireFromStream = async (
  stream: HarnessSpawnStream,
  accept: (sessionId: string) => boolean,
  ingest?: TelemetryIngestSink,
  stdoutSink?: HarnessStreamSink,
): Promise<AcquisitionOutcome> => {
  const facts = emptyFacts();
  let observedId: string | undefined;
  let acquisitionSettled = false;
  let resolveAcquisition: (() => void) | undefined;
  const acquisition = new Promise<void>((resolve) => {
    resolveAcquisition = resolve;
  });
  const settleAcquisition = (): void => {
    if (acquisitionSettled) return;
    acquisitionSettled = true;
    resolveAcquisition?.();
  };

  const observeFrame = (parsed: Record<string, unknown>, sessionId: string | undefined): void => {
    if (ingest === undefined) return;
    try {
      ingest.onFrame(parsed, { sessionId });
    } catch {
      // Telemetry is non-gating: an ingest fault never disturbs the drain.
    }
  };

  const pump = (async (): Promise<void> => {
    try {
      for await (const line of stream.lines) {
        // GH-354 API-8: the artifact sink observes every RAW value, before the
        // decoder runs, so undecodable and non-object lines are captured. A sink
        // fault is non-gating and never disturbs the drain.
        if (stdoutSink !== undefined) {
          try {
            stdoutSink.write(line);
          } catch {
            // Non-gating: the artifact is an observation, not a delivery input.
          }
        }
        const parsed = decodeLine(line);
        if (parsed === undefined) continue;
        accumulate(facts, parsed);
        const candidate = sessionIdOf(parsed);
        observeFrame(parsed, observedId ?? candidate);
        if (observedId !== undefined) continue;
        if (candidate === undefined) continue;
        observedId = candidate;
        settleAcquisition();
        if (!accept(candidate)) return;
        stream.acquired();
      }
    } finally {
      settleAcquisition();
      if (stdoutSink !== undefined) {
        try {
          stdoutSink.close();
        } catch {
          // Non-gating.
        }
      }
      if (ingest !== undefined && observedId !== undefined) {
        try {
          ingest.onSessionClose(observedId);
        } catch {
          // Baseline capture is best effort and never changes the outcome.
        }
      }
    }
  })();

  const completion = (async (): Promise<HarnessEvidence> => {
    await pump;
    return evidenceFrom(facts, await stream.completion);
  })();

  await acquisition;
  if (observedId !== undefined) {
    return accept(observedId)
      ? { kind: "acquired", sessionId: observedId, completion }
      : { kind: "mismatch" };
  }
  return { kind: "absent", result: await stream.completion };
};

type SessionRecord = {
  readonly handle: HarnessSessionHandle;
  readonly descriptor: HarnessSpawnInput["descriptor"];
  readonly completion: Promise<HarnessEvidence>;
  /** The single-seat binding the spawn was resolved for (TDR-0040 A-4). */
  readonly binding?: HarnessSeatBinding;
  /** The deterministic `ticket-<REF>` title this lane spawned with (DC-3). */
  readonly title?: string;
  /** The observed termination facts, replayed by a second terminate (DC-4). */
  termination?: HarnessTerminateResult;
};

/** Build the opencode session port over injected I/O seams. */
export const createOpencodeSession = (options: OpencodeHarnessOptions): HarnessSessionPort => {
  const sessions = new Map<string, SessionRecord>();
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const capabilities = options.capabilities ?? OPENCODE_CAPABILITIES;
  const mode = options.mode ?? DEFAULT_HARNESS_MODE;
  /**
   * The pre-session gate (GH-335 F-1, F-2): evaluated before any session-bearing
   * process, any lease, and any attempt record. The gate is read at each call so
   * a composition-resolved verdict reaches the adapter for its own run; an
   * adapter constructed without one is a delivered test double and keeps its
   * delivered spawn behaviour.
   */
  const preSessionRefusal = (): HarnessResult<never> | undefined => {
    const versionVerdict = options.versionGate?.().verdict ?? options.versionVerdict ?? "inside";
    if (versionVerdict === "outside") {
      return failure("harness.version.unsupported", {
        summary: `observed harness version ${options.versionGate?.().observedVersion ?? options.observedVersion ?? "unknown"} is outside the supported window`,
      });
    }
    if (versionVerdict === "indeterminate") {
      return failure("harness.version.unknown", {
        summary: "the harness version could not be determined",
      });
    }
    const resolvedMode = options.versionGate?.().mode ?? mode;
    if (!(SUPPORTED_HARNESS_MODES as readonly string[]).includes(resolvedMode)) {
      return failure("harness.mode.unavailable", {
        summary: `requested mode ${resolvedMode} is unavailable; supported modes are ${SUPPORTED_HARNESS_MODES.join(", ")}`,
      });
    }
    return undefined;
  };

  /**
   * The per-spawn binding check (GH-335 F-3, TDR-0040): the caller supplies one
   * agent identity or none, and the composition supplies the resolver's single
   * seat. A named agent that arrives without a resolved binding is a contract
   * violation and never becomes a silent spawn; an unrepresentable resolved
   * model refuses before any seam sees a descriptor.
   */
  const bindingOf = (input: {
    readonly agent?: string;
    readonly binding?: HarnessSeatBinding;
  }): HarnessResult<HarnessSeatBinding | undefined> => {
    if (options.bindingSeams === undefined) {
      if (input.agent === undefined && input.binding === undefined)
        return { ok: true, value: undefined };
      return {
        ok: false,
        error: {
          kind: "config",
          code: "config.value.invalid",
          field: "binding",
          summary: "the composition supplied no binding seams for a named agent",
        },
      };
    }
    const violation = options.bindingSeams.identityViolation(input.agent);
    if (violation !== undefined) {
      return {
        ok: false,
        error: {
          kind: "config",
          code: "config.value.invalid",
          field: violation.field,
          summary: violation.summary,
        },
      };
    }
    if (input.binding === undefined) {
      if (input.agent === undefined) return { ok: true, value: undefined };
      return {
        ok: false,
        error: {
          kind: "config",
          code: "config.value.invalid",
          field: "binding",
          summary: `agent ${input.agent} reached the adapter without a resolved single-seat binding`,
        },
      };
    }
    const expressibility = options.bindingSeams.expressibility(input.binding);
    if (!expressibility.ok) {
      return failure("harness.profile.model-unrepresentable", {
        field: "seat",
        summary: expressibility.summary,
      });
    }
    return { ok: true, value: input.binding };
  };

  /** The binding's invocation pair, appended once per invocation. */
  const bindingArgsFor = (binding: HarnessSeatBinding | undefined): readonly string[] =>
    binding === undefined || options.bindingSeams === undefined
      ? []
      : options.bindingSeams.invocationArgs(binding);

  /** Build the child environment with the binding's declared record map. */
  const environmentFor = (
    descriptor: HarnessSpawnInput["descriptor"],
    binding: HarnessSeatBinding | undefined,
  ) => {
    const records =
      binding === undefined || options.bindingSeams === undefined
        ? undefined
        : options.bindingSeams.environmentRecords(binding);
    const context =
      records === undefined || Object.keys(records).length === 0 ? undefined : { record: records };
    return options.buildEnvironment(descriptor, context);
  };

  /** The stream options a spawn, resume, or deliver hands to the starter as data. */
  const streamOptions = (
    cwd: string,
    env: Readonly<Record<string, string>>,
    stdin?: string,
    stdoutSink?: HarnessStreamSink,
    output?: { readonly stdoutPath?: string; readonly stderrPath?: string } | undefined,
  ): HarnessSpawnStreamOptions => ({
    cwd,
    env,
    ...(stdin === undefined ? {} : { stdin }),
    handleTimeoutMs: options.handleTimeoutMs ?? DEFAULT_HANDLE_TIMEOUT_MS,
    ...(options.sessionTimeoutMs === undefined
      ? {}
      : { sessionTimeoutMs: options.sessionTimeoutMs }),
    ...(stdoutSink === undefined ? {} : { stdoutSink }),
    ...(output?.stdoutPath === undefined ? {} : { stdoutPath: output.stdoutPath }),
    ...(output?.stderrPath === undefined ? {} : { stderrPath: output.stderrPath }),
  });

  /** Resolve the file-backed output paths for one stream (GH-417 API-6). */
  const streamOutputOf = (input: {
    readonly workItemRef: string;
    readonly streamKind: HarnessStreamKind;
    readonly streamContext?: HarnessStreamContext;
  }): { readonly stdoutPath?: string; readonly stderrPath?: string } | undefined => {
    const factory = options.streamOutputFor;
    if (factory === undefined) return undefined;
    const attemptId = input.streamContext?.attemptId;
    const iterationOrdinal = input.streamContext?.iterationOrdinal;
    try {
      return factory({
        workItemRef: input.workItemRef,
        streamKind: input.streamKind,
        recordedAt: options.now(),
        ...(attemptId === undefined ? {} : { attemptId }),
        ...(iterationOrdinal === undefined ? {} : { iterationOrdinal }),
      });
    } catch {
      return undefined;
    }
  };

  /**
   * Build one stream's artifact sink BEFORE the stream starts (GH-354 API-8).
   * An absent factory, or a factory fault, keeps the delivered behaviour.
   */
  const streamSinkOf = (input: {
    readonly workItemRef: string;
    readonly streamKind: HarnessStreamKind;
    readonly streamContext?: HarnessStreamContext;
  }): HarnessStreamSink | undefined => {
    const factory = options.streamSinkFor;
    if (factory === undefined) return undefined;
    const attemptId = input.streamContext?.attemptId;
    const iterationOrdinal = input.streamContext?.iterationOrdinal;
    try {
      return factory({
        workItemRef: input.workItemRef,
        streamKind: input.streamKind,
        recordedAt: options.now(),
        ...(attemptId === undefined ? {} : { attemptId }),
        ...(iterationOrdinal === undefined ? {} : { iterationOrdinal }),
      });
    } catch {
      return undefined;
    }
  };

  const run = async (
    input: HarnessSpawnInput,
    argsFor: () => readonly string[],
    stdin: string,
  ): Promise<HarnessResult<HarnessSessionHandle>> => {
    const refusal = preSessionRefusal();
    if (refusal !== undefined) return refusal;
    const args = argsFor();
    const resolved = bindingOf(input);
    if (!resolved.ok) return resolved;
    const binding = resolved.value;
    const environment = environmentFor(input.descriptor, binding);
    if (!environment.ok) return environment;
    const streamIdentity = {
      workItemRef: input.workItemRef,
      streamKind: "spawn" as const,
      ...(input.streamContext === undefined ? {} : { streamContext: input.streamContext }),
    };
    const sink = streamSinkOf(streamIdentity);
    const output = input.output ?? streamOutputOf(streamIdentity);
    const stream = options.starter(
      options.command,
      [...args, ...bindingArgsFor(binding)],
      streamOptions(input.descriptor.workDirectory, environment.value, stdin, sink, output),
    );
    const telemetry = options.telemetrySinkFor?.({ workItemRef: input.workItemRef });
    const outcome = await acquireFromStream(stream, () => true, telemetry, sink);
    if (outcome.kind !== "acquired") {
      stream.kill();
      const result = outcome.kind === "absent" ? outcome.result : undefined;
      if (result !== undefined && (result.status !== 0 || result.timedOut)) {
        return failure("harness.spawn.refused", {
          status: result.status,
          summary: result.timedOut
            ? "harness spawn timed out waiting for the session identifier (acquisition timeout)"
            : "harness exited non-zero without machine-readable output",
        });
      }
      return failure("harness.spawn.invalid-output", {
        summary: "harness spawn output carried no session id",
      });
    }
    const handle: HarnessSessionHandle = {
      harnessKind: "opencode",
      sessionId: outcome.sessionId,
      treeRoot: outcome.sessionId,
      workItemRef: input.workItemRef,
      // GH-348 DM-3: the session handle carries the process it leads when the
      // starter reports one; an absent fact stays absent (never `0`).
      ...(stream.pid === undefined ? {} : { pid: stream.pid }),
    };
    sessions.set(outcome.sessionId, {
      handle,
      descriptor: input.descriptor,
      completion: outcome.completion,
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(binding === undefined ? {} : { binding }),
    });
    return { ok: true, value: handle };
  };

  const gap = (capability: string): HarnessResult<never> => ({
    ok: false,
    error: {
      kind: "harness",
      code: "harness.capability.gap",
      field: "capability",
      summary: `opencode does not declare ${capability}`,
    },
  });

  const resume = async (
    input: HarnessResumeInput,
    streamKind: HarnessStreamKind,
  ): Promise<HarnessResult<HarnessSessionHandle>> => {
    if (!capabilities.supportedOperations.includes("resume")) {
      return gap("resume");
    }
    const refusal = preSessionRefusal();
    if (refusal !== undefined) return refusal;
    const record = sessions.get(input.handle.sessionId);
    const descriptor = record?.descriptor ?? input.descriptor;
    if (descriptor === undefined) {
      return failure("harness.session.unknown", {
        summary: `session ${input.handle.sessionId} has no declared execution environment`,
      });
    }
    // A resume continues the binding its spawn declared; a caller-supplied
    // binding is the same single seat and never adds one (TC-HARNESS-016).
    const resolved = bindingOf({
      ...(input.agent === undefined ? {} : { agent: input.agent }),
      ...(input.binding === undefined ? {} : { binding: input.binding }),
    });
    if (!resolved.ok) return resolved;
    const binding = resolved.value ?? record?.binding;
    const environment = environmentFor(descriptor, binding);
    if (!environment.ok) return environment;
    // GH-347 API-6: the session id stays ADJACENT to `--session`; the binding's
    // `--agent`/`--model` pair is appended after it, never between the flag and
    // its value.
    const resumeBase = options.resumeArgs ?? [];
    const resumeArgv = resumeBase.includes("--session")
      ? [
          ...resumeBase.flatMap((arg) =>
            arg === "--session" ? [arg, input.handle.sessionId] : [arg],
          ),
          ...bindingArgsFor(binding),
        ]
      : [...resumeBase, ...bindingArgsFor(binding), input.handle.sessionId];
    const streamIdentity = {
      workItemRef: input.handle.workItemRef,
      streamKind,
      ...(input.streamContext === undefined ? {} : { streamContext: input.streamContext }),
    };
    const sink = streamSinkOf(streamIdentity);
    const output = input.output ?? streamOutputOf(streamIdentity);
    const stream = options.starter(
      options.command,
      resumeArgv,
      streamOptions(descriptor.workDirectory, environment.value, input.prompt, sink, output),
    );
    const outcome = await acquireFromStream(
      stream,
      (sessionId) => sessionId === input.handle.sessionId,
      options.telemetrySinkFor?.({ workItemRef: input.handle.workItemRef }),
      sink,
    );
    if (outcome.kind === "mismatch") {
      stream.kill();
      return failure("harness.session.unknown", {
        summary: "resumed stream identified a different session than the caller's handle",
      });
    }
    if (outcome.kind === "absent") {
      stream.kill();
      return failure("harness.session.unknown", {
        status: outcome.result.status,
        summary: outcome.result.timedOut
          ? "harness resume timed out waiting for the session identifier (acquisition timeout)"
          : "resume target is unknown or refused",
      });
    }
    const handle: HarnessSessionHandle = {
      ...input.handle,
      treeRoot: record?.handle.treeRoot ?? input.handle.treeRoot,
      // GH-348 DM-3: a resumed stream is a NEW live process tree, so the handle
      // carries the resumed child's pid when the starter reports it.
      ...(stream.pid === undefined ? {} : { pid: stream.pid }),
    };
    // GH-347 AC-F3-1: a resume continues a session recorded by an earlier
    // process, so the resumed stream's completion is registered even when this
    // process never spawned it and the run is role-less. Without this the cold
    // resume acquires a handle whose collect reports `harness.session.unknown`.
    sessions.set(input.handle.sessionId, {
      handle,
      descriptor: record?.descriptor ?? descriptor,
      completion: outcome.completion,
      // GH-347 AC-F5-5, TDR-0051 DC-4: a resumed stream is a NEW live process
      // tree, so the previous termination fact is CLEARED. Inheriting it would
      // make iteration 2+ of the restart loop unsignalable while its process is
      // still alive.
      ...(record?.title === undefined ? {} : { title: record.title }),
      ...(binding === undefined ? {} : { binding }),
    });
    return { ok: true, value: handle };
  };

  return {
    // GH-347 AC-F5-4: the port reports the RESOLVED declaration its own
    // terminate/resume/session-list gates read, so the declaration and the
    // implementation cannot diverge.
    capabilities,
    spawn: (input) =>
      run(
        input,
        () => [
          ...(options.spawnArgs ?? []),
          // GH-347 API-6: exactly one deterministic `--title` on a fresh spawn;
          // a resume never carries one.
          ...(input.title === undefined ? [] : ["--title", input.title]),
        ],
        input.prompt,
      ),
    deliver: (input) => resume(input, "deliver"),
    resume: (input) => resume(input, "resume"),
    terminate: async (
      input: HarnessTerminateInput,
    ): Promise<HarnessResult<HarnessTerminateResult>> => {
      if (!capabilities.supportedOperations.includes("terminate")) return gap("terminate");
      const record = sessions.get(input.handle.sessionId);
      // An already-exited or unknown session is SUCCESS, never an error
      // (GH-347 AC-F5-5, TDR-0051 DC-4). A separately invoked stop command has
      // no in-memory record, so the exact identity over the host process table
      // is the delivered cross-process resolution (GH-413 F-9): the session id
      // or its deterministic work-item title, never a broad pattern.
      const signalTargets = async (): Promise<HarnessTerminateResult> => {
        const tree = options.terminateTree;
        if (tree === undefined) {
          return { terminated: false, escalated: false, reaped: false };
        }
        const title = record?.title ?? `ticket-${input.handle.workItemRef}`;
        const { targets, matched } = exactIdentityTargets({
          table: tree.list(),
          sessionId: input.handle.sessionId,
          title,
        });
        // GH-495 DEC-04: the signal is decided by the group's contents, not the
        // mode. A group with no server-shaped process gets the delivered group
        // signal with the direct-pid fallback; a group that holds one is
        // narrowed to the exact target pid and its non-server members, so the
        // shared server survives; a declared shared mode signals only the exact
        // client pid. A delivered double without the primitives keeps the
        // delivered tree signal.
        const signalExact = (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean =>
          tree.signalPid === undefined ? tree.signalTree(pid, signal) : tree.signalPid(pid, signal);
        const signalGroup = (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean =>
          tree.signalGroup === undefined
            ? tree.signalTree(pid, signal)
            : tree.signalGroup(pid, signal);
        const terminateMode = options.versionGate?.().mode ?? mode;
        const signalOne = (target: TerminateTarget, signal: "SIGTERM" | "SIGKILL"): boolean => {
          if (terminateMode !== "per-invocation-private-server") {
            return signalExact(target.pid, signal);
          }
          if (!target.groupHoldsServer) return signalGroup(target.pid, signal);
          let delivered = signalExact(target.pid, signal);
          for (const peer of target.groupPeers) {
            delivered = signalExact(peer, signal) || delivered;
          }
          return delivered;
        };
        const termSignals = targets.filter((target) => signalOne(target, "SIGTERM")).length;
        if (options.terminateWait !== undefined) await options.terminateWait(input.graceMs);
        const live = new Set(tree.list().map((entry) => entry.pid));
        const survivors = targets.filter((target) => live.has(target.pid));
        const escalated = survivors.length > 0;
        if (escalated) {
          for (const survivor of survivors) signalOne(survivor, "SIGKILL");
        }
        return {
          terminated: termSignals > 0,
          escalated,
          reaped: matched,
        };
      };
      if (record === undefined) {
        return { ok: true, value: await signalTargets() };
      }
      // Idempotent: a second terminate signals nothing further and replays the
      // facts the FIRST call observed.
      if (record.termination !== undefined) {
        return { ok: true, value: record.termination };
      }
      const value = await signalTargets();
      record.termination = value;
      return { ok: true, value };
    },
    collect: async (input) => {
      const record = sessions.get(input.handle.sessionId);
      if (record === undefined) {
        return failure("harness.session.unknown", {
          summary: `session ${input.handle.sessionId} has no collected facts`,
        });
      }
      return { ok: true, value: await record.completion };
    },
    classify: options.classify,
    liveness: async () => {
      const facts = options.livenessFacts ?? [];
      const declared = capabilities.livenessSources;
      const sourced = facts.filter((fact) => declared.includes(fact.kind));
      const absenceReasons = Object.fromEntries(
        HARNESS_LIVENESS_KINDS.filter((kind) => !declared.includes(kind)).map((kind) => [
          kind,
          "harness-unsupported",
        ]),
      ) as Partial<Record<HarnessLivenessKind, "harness-unsupported" | "not-observed">>;
      const declaredSourcedSignals = capabilities.sourcedSignalSources ?? [];
      const sourcedSignalFacts = (options.sourcedSignals ?? []).filter(
        (fact) => fact.status === "sourced" && declaredSourcedSignals.includes(fact.kind),
      );
      const sourcedSignalAbsenceReasons = Object.fromEntries(
        ECONOMICS_SOURCED_SIGNAL_KINDS.filter((kind) => !declaredSourcedSignals.includes(kind)).map(
          (kind) => [kind, "harness-unsupported"],
        ),
      ) as Partial<
        Record<
          (typeof ECONOMICS_SOURCED_SIGNAL_KINDS)[number],
          "harness-unsupported" | "not-observed"
        >
      >;
      return {
        ok: true,
        value: options.assembleLiveness({
          sourced,
          absenceReasons,
          sourcedSignalFacts,
          sourcedSignalAbsenceReasons,
        }),
      };
    },
    listSessions: async (input: HarnessListInput) => {
      if (!capabilities.supportedOperations.includes("session-list")) {
        return gap("session-list");
      }
      const refusal = preSessionRefusal();
      if (refusal !== undefined) return refusal;
      const descriptor = input.descriptor;
      if (descriptor === undefined) {
        return failure("harness.listing.invalid-output", {
          summary: "session listing requires a declared execution environment",
        });
      }
      const environment = options.buildEnvironment(descriptor);
      if (!environment.ok) return environment;
      const result = await options.runner(options.command, options.listArgs ?? [], {
        cwd: descriptor.workDirectory,
        env: environment.value,
        timeout,
      });
      if (result.timedOut || result.status !== 0) {
        return failure("harness.listing.invalid-output", {
          status: result.status,
          summary: "session listing exited non-zero",
        });
      }
      let decoded: unknown;
      try {
        decoded = JSON.parse(result.stdout);
      } catch {
        return failure("harness.listing.invalid-output", {
          summary: "session listing output was not JSON",
        });
      }
      const entries = Array.isArray(decoded)
        ? decoded
        : isRecord(decoded) && Array.isArray(decoded.sessions)
          ? decoded.sessions
          : undefined;
      if (entries === undefined) {
        return failure("harness.listing.invalid-output", {
          summary: "session listing output carried no session array",
        });
      }
      const handles: HarnessSessionHandle[] = [];
      for (const entry of entries) {
        if (!isRecord(entry)) {
          return failure("harness.listing.invalid-output", {
            summary: "a session listing entry was not an object",
          });
        }
        const sessionId = sessionIdOf(entry);
        if (sessionId === undefined) {
          return failure("harness.listing.invalid-output", {
            summary: "a session listing entry carried no session id",
          });
        }
        const treeRoot =
          typeof entry.treeRoot === "string" && entry.treeRoot.length > 0
            ? entry.treeRoot
            : typeof entry.parentId === "string" && entry.parentId.length > 0
              ? entry.parentId
              : sessionId;
        handles.push({
          harnessKind: "opencode",
          sessionId,
          treeRoot,
          workItemRef: input.workItemRef,
        });
      }
      const cap = HARNESS_MAX_SESSIONS;
      if (handles.length <= cap) return { ok: true, value: { handles } };
      return {
        ok: true,
        value: {
          handles: handles.slice(0, cap),
          truncation: { truncated: true, omitted: handles.length - cap, cap },
        },
      };
    },
  };
};
