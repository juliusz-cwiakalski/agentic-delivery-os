/**
 * The daemon command composition root (GH-238 F-1, F-3, F-15).
 *
 * Composes the resident runtime over the injected state store, the daemon lock,
 * the clock, the local transport, the process supervisor, the recovery
 * persistence, and the platform supervisor. It imports no merge execution.
 */

import {
  createLaneExecutor,
  createNodeClock,
  createNodeProcessPort,
  createSupervisorAdapter,
} from "@delivery-os/adapters/daemon";
import { createNodeServiceEdge } from "@delivery-os/adapters/service";
import {
  createControlServer,
  createDaemonRuntime,
  createEventProjector,
  createLaneLaunchPlanner,
  type DispatchTruthReads,
  daemonScopeDigest,
  decodeControlLine,
  detectDaemonEffects,
  dispatchLogFileName,
  dispatchLogsFamilyRoot,
  dispatchLogsRefDirectory,
  encodeControlFrame,
  evaluateRestartBudget,
  readDaemonHeartbeat,
  readDaemonInstance,
  readDaemonLanes,
  readDaemonStatus,
  readQueueEntries,
  readStateServiceLock,
  recordDaemonDispatchResult,
  recordResumeIntent,
  resolveDaemonSettings,
  runSupervisionCycle,
  stateServiceAvailability,
  uninstallSupervisor,
} from "@delivery-os/core";
import {
  CONTROL_PROTOCOL_CURRENT,
  CONTROL_TOPICS,
  type ConfigFailure,
  type ConfigNodeOrigins,
  type ConfigValue,
  type ControlConnection,
  type ControlEnvelopeEventData,
  type ControlTopic,
  type ControlTransport,
  type CredentialPort,
  DAEMON_HEARTBEAT_STATES,
  DAEMON_MAX_FRAME_BYTES,
  DAEMON_MAX_STATUS_LANES,
  DAEMON_SUPERVISOR_COMMAND_FORMS,
  DAEMON_SUPERVISOR_RESTART_POLICIES,
  DAEMON_SUPERVISOR_SERVICE_TYPES,
  type DaemonClockPort,
  type DaemonInstanceRecord,
  type DaemonLaneRecord,
  type DaemonLockPort,
  type DaemonProcessPort,
  type DaemonRecoveryPort,
  type DaemonSettings,
  type DaemonStartData,
  type DaemonStartMode,
  type DaemonStopMode,
  type DaemonSupervisorDescriptor,
  type DaemonSupervisorKind,
  type DaemonWakePort,
  DISPATCH_DEFAULT_EVIDENCE_CLASS,
  type DispatchEvidenceClass,
  type DispatchHandoverState,
  ECONOMICS_EXHAUSTION_OPTIONS,
  type HarnessEvidence,
  type HarnessExecutionEnvironmentDescriptor,
  type HarnessKind,
  type HarnessSessionPort,
  type HarnessStreamContext,
  type HarnessStreamKind,
  type LaneExecutorPort,
  type LaneHandle,
  type LaneLaunchRequest,
  LOCAL_CALLER_PRINCIPAL,
  type ProviderConfiguration,
  type ProviderProfileConfiguration,
  type ProviderWatchMappingPort,
  QUEUE_MAX_ENTRIES,
  type QuotaTransport,
  type Result,
  STATE_SERVICE_LOCK_NAME,
  type StateRecord,
  type StateServiceEdgePort,
  type StateServiceLockRecord,
  type StateStorePort,
  type SupervisorPort,
} from "@delivery-os/core/contracts";
import { createProviderObservationRefresher } from "@delivery-os/core/provider";
import {
  appendBlockerQuestion,
  appendEconomicsRestartEvent,
  createNodeStateEdge,
  createStateStore,
  ensureEconomicsExhaustionRecord,
  readBlockerLedger,
  readEconomicsRecords,
} from "@delivery-os/core/state";
/**
 * The acquired configuration a composing entrypoint resolved for this
 * invocation, in the shape the delivered settings resolution consumes it.
 */
export type ComposedDaemonSettingsInput = {
  readonly values: Readonly<Record<string, ConfigValue>>;
  readonly origins: ConfigNodeOrigins;
};

/**
 * The ONE place that supplies a state directory to the delivered daemon settings
 * resolution (GH-288 F-6, AC-F6-4, DEC-12).
 *
 * The caller passes the policy-derived PROJECT state root, so the socket path
 * derives from the repository's own state root and the delivered
 * inside-the-state-directory rule keeps refusing an outside path. The settings
 * resolution itself is unchanged and the daemon family stays unmounted (NG-4);
 * reverting this argument to the host root is the mutation AC-F6-4 records.
 *
 * A composing entrypoint that acquired configuration for its invocation passes
 * it here rather than calling the delivered resolver itself, so this stays the
 * one site that reaches it (GH-286 F-4, GH-288 AC-F6-4).
 */
export const resolveProjectDaemonSettings = (
  projectStateRoot: string,
  acquired?: ComposedDaemonSettingsInput,
): Result<DaemonSettings, ConfigFailure> =>
  resolveDaemonSettings(acquired?.values ?? {}, acquired?.origins ?? {}, {
    stateDirectory: projectStateRoot,
  });

import type { DaemonCommandRuntime as CommandRuntime } from "./commands/daemon.js";
import type { StateServiceCommandRuntime } from "./commands/state-service.js";

/** TDR-0095 D-1.2 readiness and stop bounds, in milliseconds. */
const SERVICE_START_TIMEOUT_MS = 5_000;
const SERVICE_STOP_TIMEOUT_MS = 5_000;
const SERVICE_POLL_MS = 50;

type DaemonProviderObservationInput = {
  readonly profiles: ProviderProfileConfiguration;
  readonly credentials: ProviderConfiguration["credentials"];
  readonly credentialPort: CredentialPort;
  readonly transport: QuotaTransport;
  readonly mappings: ProviderWatchMappingPort;
};

type DaemonProviderObservationComposition =
  | (() => Promise<unknown> | unknown)
  | { readonly resolve: () => DaemonProviderObservationInput | undefined };

/** GH-417 API-2: the bounded wait for a fresh supervised daemon instance after start. */
export const DAEMON_SUPERVISED_START_CONFIRM_TIMEOUT_MS = 5_000;
export const DAEMON_SUPERVISED_START_CONFIRM_POLL_MS = 50;

export type DaemonComposition = {
  readonly store: StateStorePort;
  readonly lock: DaemonLockPort;
  readonly settings: DaemonSettings;
  readonly restartBound: number;
  readonly stateDirectory: string;
  /**
   * The value the `<environmentName>` binding names in the detached child's
   * environment and in the installed unit. Absent keeps `stateDirectory`, the
   * delivered one-directory shape; a repository-scoped policy passes the host
   * root here so the child re-resolves the same project state root from it.
   */
  readonly stateDirectoryEnvironmentValue?: string;
  /**
   * The directory the installed unit runs in. Absent keeps the delivered unit
   * shape; a project-scoped state root needs the checkout root so the unit
   * process resolves the same project rather than the declared `unbound` scope.
   */
  readonly workingDirectory?: string;
  readonly unit: string;
  readonly binary: string;
  readonly environmentName: string;
  readonly supervisorKind?: DaemonSupervisorKind;
  readonly clock?: DaemonClockPort;
  readonly processPort?: DaemonProcessPort;
  readonly transport?: ControlTransport;
  /** The bounded accepted-connection close log sink; absent records nothing. */
  readonly logLine?: (line: string) => void;
  readonly socketPath?: string;
  readonly daemonEntry?: string;
  /** The composing process id; a positive integer is forwarded to the runtime. */
  readonly pid?: number;
  /** The process signal subscription seam the foreground lifetime owns. */
  readonly signalHost?: {
    readonly once: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
    readonly removeListener: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
  };
  /**
   * The additional variables the detached child receives. Merged beneath the
   * authoritative state-directory binding, which is written last; omitting
   * the input keeps the delivered single-variable spawn.
   */
  readonly reentryEnvironment?: Readonly<Record<string, string>>;
  readonly newFenceToken: () => string;
  readonly newLockToken: () => string;
  readonly newInstanceId: () => string;
  readonly nowIso?: () => string;
  readonly mergeCodePath?: "absent" | "present";
  /** The injected resident-daemon landing duty (GH-565 AC-13); absent keeps it uncomposed. */
  readonly landingPass?: () => Promise<unknown> | unknown;
  /**
   * The daemon-start park recovery pass (GH-557 AC-04); run once on start
   * after reconciliation. Absent keeps the delivered start unchanged.
   */
  readonly parkRecovery?: () => Promise<unknown> | unknown;
  /**
   * The failed/absent pause-frame append warnings to disclose beside the
   * unchanged daemon outcome (GH-557 AC-06, RFIND-23); drained into `logLine`.
   */
  readonly takePauseDisclosureWarnings?: () => readonly string[];
  /**
   * The provider-observation duty (GH-420 AC-14): either a direct callback or
   * the provider inputs composed through the shared refresh seam over the
   * preference-chain providers with their declared maxAgeSeconds freshness.
   */
  readonly providerObservation?: DaemonProviderObservationComposition;
  readonly runtime?: ReturnType<typeof createDaemonRuntime>;
  /** The platform supervisor adapter; absent composes the real systemd adapter on Linux. */
  readonly supervisor?: SupervisorPort;
  /** Injected platform for the real supervisor adapter; defaults to the host. */
  readonly platform?: "linux" | "darwin" | "win32";
  /** The user config directory the real supervisor adapter writes under. */
  readonly supervisorConfigDirectory?: string;
  /** The injected wake source for the resident loop. */
  readonly wake?: DaemonWakePort;
  /** The injected lane executor; absence is the declared supervise-only mode. */
  readonly executor?: LaneExecutorPort;
  /**
   * Whether each iteration runs the blocker-answer consumer. Default true. A
   * false value composes the iteration with that optional consumer absent, which
   * is the delivered optional-port shape the publish-tick cost case measures.
   */
  readonly processBlockerAnswers?: boolean;
  /** The delivered scheduling seam the supervision cycle consumes. */
  readonly supervision?: {
    readonly nextAction: Parameters<typeof runSupervisionCycle>[0]["ports"]["nextAction"];
    readonly claim: Parameters<typeof runSupervisionCycle>[0]["ports"]["claim"];
    readonly release: Parameters<typeof runSupervisionCycle>[0]["ports"]["release"];
    /**
     * The nomination gate (GH-294 F-1, TDR-0028 D3, OQ-TP-4): the claim
     * path's first admission predicate, the same resolve identities as the
     * one-shot path. The composition supplies it over the shared
     * nomination predicate; absent keeps the delivered behavior.
     */
    readonly nominate?: Parameters<typeof runSupervisionCycle>[0]["ports"]["nominate"];
    /** GH-421: the shared switch-or-park watch ports the supervision cycle consumes. */
    readonly peakPause?: Parameters<typeof runSupervisionCycle>[0]["ports"]["peakPause"];
  };
  /** The daemon's effect-detection duty (one bounded query per unresolved effect). */
  readonly detectEffects?: () => Promise<unknown>;
  /** The effect ports composed into `detectDaemonEffects` when no override is given. */
  readonly effects?: {
    readonly list: () => readonly import("@delivery-os/core/contracts").OutboxEffectRecord[];
    readonly logSince: (
      baselineHead: string,
    ) => Promise<import("@delivery-os/core/contracts").CommitLogRead>;
    readonly record: (request: {
      readonly effectId: string;
      readonly baselineHead?: string;
      readonly queryVerdict: "found" | "not-found" | "unreadable";
      readonly discoveredSha?: string;
    }) => { readonly ok: true } | { readonly ok: false; readonly code: string };
  };
  /** The lane-liveness cadence; defaults to the heartbeat interval. */
  readonly livenessIntervalMs?: number;
  /** The daemon build identity carried to the state-service lifecycle ensure. */
  readonly buildId?: string;
  /**
   * The resident state-service runtime the lifecycle adapter reads the one
   * status verdict and start-failure diagnosis from; absent keeps the delivered
   * daemon without a state-service lifecycle.
   */
  readonly stateServiceRuntime?: Pick<StateServiceCommandRuntime, "status" | "migrate">;
  /**
   * The socket status probe the lifecycle adapter polls for readiness; present
   * only beside `stateServiceRuntime` and `buildId`.
   */
  readonly stateServiceSocketProbe?: () => Promise<
    { readonly ok: true; readonly root: string } | { readonly ok: false; readonly root?: string }
  >;
  /**
   * GH-542 D-1.9: the late-bound store's rebind, called inside a successful
   * lifecycle ensure and only there so every holder sees the ensured service.
   */
  readonly rebindStateStore?: () => void;
  /**
   * The dispatch lane composition (GH-239 F-10): the harness session port, the
   * execution-environment descriptor, and the declared environment names. When
   * present, the production planner and executor become available and the
   * daemon path records one attempt per classified lane.
   */
  readonly lane?: {
    readonly session: HarnessSessionPort;
    readonly descriptor: HarnessExecutionEnvironmentDescriptor;
    readonly declaredEnvironment: readonly string[];
    readonly lifecyclePrompt: (request: LaneLaunchRequest) => string;
    readonly repository: string;
    readonly handoverState: DispatchHandoverState;
    readonly evidenceClass?: DispatchEvidenceClass;
    readonly readTruth: () => Promise<DispatchTruthReads>;
    readonly collectEvidence: (handle: LaneHandle) => Promise<HarnessEvidence | undefined>;
    /** The dispatch-log family root the lane-owned output files live under. */
    readonly dispatchLogFamilyRoot?: string;
  };
};

/** The lane-owned file-backed output paths beneath the dispatch-log family root (GH-417 API-6). */
const laneOutputPathsFor = (input: {
  readonly familyRoot: string;
  readonly ref: string;
  readonly recordedAt: string;
  readonly streamKind: HarnessStreamKind;
  readonly attemptId?: string;
  readonly iterationOrdinal?: number;
}): { readonly stdoutPath: string; readonly stderrPath: string } => {
  const directory = `${dispatchLogsRefDirectory(input.familyRoot, input.ref)}/lane-output`;
  const stem = dispatchLogFileName({
    recordedAt: input.recordedAt,
    streamKind: input.streamKind,
    segmentOrdinal: 1,
    ...(input.attemptId === undefined ? {} : { attemptId: input.attemptId }),
    ...(input.iterationOrdinal === undefined ? {} : { iterationOrdinal: input.iterationOrdinal }),
  }).replace(/\.log$/u, "");
  return {
    stdoutPath: `${directory}/${stem}.stdout.log`,
    stderrPath: `${directory}/${stem}.stderr.log`,
  };
};

/** Compose lane-owned file-backed output paths into every lane session stream. */
const withLaneOutputPaths = (
  session: HarnessSessionPort,
  input: { readonly familyRoot: string; readonly nowIso: () => string },
): HarnessSessionPort => {
  const outputFor = (
    ref: string,
    streamKind: HarnessStreamKind,
    streamContext: HarnessStreamContext | undefined,
  ): { readonly stdoutPath: string; readonly stderrPath: string } => {
    const attemptId = streamContext?.attemptId;
    const iterationOrdinal = streamContext?.iterationOrdinal;
    return laneOutputPathsFor({
      familyRoot: input.familyRoot,
      ref,
      recordedAt: input.nowIso(),
      streamKind,
      ...(attemptId === undefined ? {} : { attemptId }),
      ...(iterationOrdinal === undefined ? {} : { iterationOrdinal }),
    });
  };
  return {
    ...session,
    spawn: (spawnInput) =>
      session.spawn({
        ...spawnInput,
        output: outputFor(spawnInput.workItemRef, "spawn", spawnInput.streamContext),
      }),
    deliver: (deliverInput) =>
      session.deliver({
        ...deliverInput,
        output: outputFor(deliverInput.handle.workItemRef, "deliver", deliverInput.streamContext),
      }),
    resume: (resumeInput) =>
      session.resume({
        ...resumeInput,
        output: outputFor(resumeInput.handle.workItemRef, "resume", resumeInput.streamContext),
      }),
  };
};

const supervisorDescriptor = (input: {
  readonly kind: DaemonSupervisorKind;
  readonly unit: string;
  readonly scope: string;
  readonly installed: boolean;
  readonly linger: boolean;
  readonly environmentName?: string;
  readonly stateDirectory?: string;
}): DaemonSupervisorDescriptor => ({
  kind: input.kind,
  installed: input.installed,
  unit: input.unit,
  scope: input.scope,
  linger: input.linger,
  commandForm: DAEMON_SUPERVISOR_COMMAND_FORMS[0],
  serviceType: DAEMON_SUPERVISOR_SERVICE_TYPES[0],
  restartPolicy: DAEMON_SUPERVISOR_RESTART_POLICIES[0],
  ...(input.environmentName === undefined || input.stateDirectory === undefined
    ? {}
    : {
        environment: {
          name: input.environmentName,
          value: input.stateDirectory,
        },
      }),
});

const failure = (code: string, summary?: string) => ({
  error: {
    kind: code.split(".")[0] ?? "fallback",
    code,
    ...(summary === undefined ? {} : { summary }),
  },
});

/** One bounded watch snapshot: the closed topic plus its projected content. */
type WatchSnapshot =
  | { readonly topic: ControlTopic; readonly snapshot: unknown }
  | { readonly topic: ControlTopic; readonly event: ControlEnvelopeEventData };

const byteLength = (text: string): number => new TextEncoder().encode(text).length;

/** A composing pid is forwarded only when it is a positive integer. */
const positivePid = (pid: number | undefined): number | undefined =>
  pid !== undefined && Number.isInteger(pid) && pid > 0 ? pid : undefined;

/** The two instance operations that acquire the single-instance lock. */
const isAcquisition = (record: DaemonInstanceRecord): boolean =>
  record.operation === "acquired" || record.operation === "taken-over";

/**
 * The live holder evidence for the latest instance record: its own operation
 * must be an acquisition, its heartbeat must belong to it, and the age must be
 * strictly below the composed lock-staleness bound — the same rule `status`,
 * `queue`, and `lanes` apply. An absent, unreadable, foreign-owned, or stale
 * heartbeat is not live, so no evidence is returned.
 */
const liveHolder = (
  instance: DaemonInstanceRecord,
  heartbeat: ReturnType<typeof readDaemonHeartbeat>,
  nowMs: number,
  lockStalenessMs: number,
): { readonly beatAt: string; readonly ageMs: number } | undefined => {
  if (!isAcquisition(instance)) return undefined;
  if (!heartbeat.ok || heartbeat.latest === undefined) return undefined;
  if (heartbeat.latest.instanceId !== instance.instanceId) return undefined;
  const beatAt = heartbeat.latest.beatAt;
  const ageMs = nowMs - Date.parse(beatAt);
  return ageMs < lockStalenessMs ? { beatAt, ageMs } : undefined;
};

/** A record accepted as this spawn's readiness: a new acquisition at or after the spawn. */
const isOwnAcquisition = (
  record: DaemonInstanceRecord | undefined,
  previousInstanceId: string | undefined,
  spawnMs: number,
): boolean => {
  if (record === undefined || !isAcquisition(record)) return false;
  return record.instanceId !== previousInstanceId || Date.parse(record.recordedAt) >= spawnMs;
};

/** Sort object keys recursively so equal content serializes identically. */
const canonicalValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, canonicalValue(record[key])]),
    );
  }
  return value;
};

const stableSerialized = (value: unknown): string => JSON.stringify(canonicalValue(value));

/**
 * Bound a projected list by a declared count cap and the frame byte bound.
 * Every dropped row sets `truncated` and names the bound that dropped it.
 */
const boundedProjection = <T>(
  items: readonly T[],
  cap: number,
  build: (visible: readonly T[], truncated: boolean, reason?: string) => unknown,
): unknown => {
  let visible = items.slice(0, cap);
  let truncated = items.length > visible.length;
  let reason = truncated ? "watch-count-bound" : undefined;
  let snapshot = build(visible, truncated, reason);
  while (byteLength(stableSerialized(snapshot)) > DAEMON_MAX_FRAME_BYTES && visible.length > 0) {
    visible = visible.slice(0, Math.floor(visible.length / 2));
    truncated = true;
    reason = "frame-max-bytes";
    snapshot = build(visible, truncated, reason);
  }
  return snapshot;
};

/** The bounded `queue` projection: refs, repositories, and priorities only. */
const queueWatchSnapshot = (
  store: StateStorePort,
  records: readonly StateRecord[],
): unknown | undefined => {
  const read = readQueueEntries(store, records);
  if (!read.ok) return undefined;
  const entries = read.latest.map((entry) => ({
    ref: entry.ref,
    ...(entry.repository === undefined ? {} : { repository: entry.repository }),
    priority: entry.priority,
  }));
  return boundedProjection(entries, QUEUE_MAX_ENTRIES, (visible, truncated, reason) => ({
    entries: visible,
    counts: { entries: visible.length },
    truncated,
    ...(reason === undefined ? {} : { truncationReason: reason }),
  }));
};

/** The bounded `lanes` projection: the latest execution record per ref. */
const lanesWatchSnapshot = (
  store: StateStorePort,
  records: readonly StateRecord[],
): unknown | undefined => {
  const read = readDaemonLanes(store, records);
  if (!read.ok) return undefined;
  const latest = new Map<string, DaemonLaneRecord>();
  for (const lane of read.records) latest.set(lane.ref, lane);
  const lanes = [...latest.values()]
    .sort((left, right) => left.ref.localeCompare(right.ref, "en"))
    .map((lane) => ({
      ref: lane.ref,
      state: lane.state,
      ...(lane.harnessKind === undefined ? {} : { harnessKind: lane.harnessKind }),
      ...(lane.sessionId === undefined ? {} : { sessionId: lane.sessionId }),
      ...(lane.classification === undefined ? {} : { classification: lane.classification }),
    }));
  return boundedProjection(lanes, DAEMON_MAX_STATUS_LANES, (visible, truncated, reason) => ({
    lanes: visible,
    counts: { lanes: visible.length },
    truncated,
    ...(reason === undefined ? {} : { truncationReason: reason }),
  }));
};

/**
 * The single bounded watch projection shared by the initial subscribe snapshot
 * and the live `stateChanges` source. A topic publishes only when its stable
 * serialized content changes; the first observation is a baseline, not an event.
 */
const createWatchState = (store: StateStorePort) => {
  const last = new Map<ControlTopic, string>();
  const baselined = new Set<ControlTopic>();
  const projector = createEventProjector();
  /** One whole-store view for a publish tick; the subscribe path reads on demand. */
  const readView = (): readonly StateRecord[] | undefined => {
    const view = store.readRecords();
    return view.ok ? view.value.records : undefined;
  };
  /**
   * A snapshot topic's bounded projection. The four event topics have none: an
   * event subscription carries no synthetic baseline (DEC-H).
   */
  const snapshotOf = (topic: ControlTopic): unknown | undefined => {
    if (topic !== "queue" && topic !== "lanes") return undefined;
    const records = readView();
    if (records === undefined) return undefined;
    return topic === "queue"
      ? queueWatchSnapshot(store, records)
      : lanesWatchSnapshot(store, records);
  };
  return {
    snapshot: snapshotOf,
    prime: (topic: ControlTopic): void => {
      const snapshot = snapshotOf(topic);
      if (snapshot === undefined) return;
      last.set(topic, stableSerialized(snapshot));
      baselined.add(topic);
    },
    changes: (): readonly WatchSnapshot[] => {
      // Exactly one whole-store read per publish tick, shared by the snapshot
      // projection and the event projection (DEC-N, NFR-2).
      const records = readView();
      if (records === undefined) return [];
      const changes: WatchSnapshot[] = [];
      for (const topic of ["queue", "lanes"] as const) {
        const snapshot =
          topic === "queue"
            ? queueWatchSnapshot(store, records)
            : lanesWatchSnapshot(store, records);
        if (snapshot === undefined) continue;
        const serialized = stableSerialized(snapshot);
        if (!baselined.has(topic)) {
          baselined.add(topic);
          last.set(topic, serialized);
          continue;
        }
        if (last.get(topic) === serialized) continue;
        last.set(topic, serialized);
        changes.push({ topic, snapshot });
      }
      // The four event topics project observed deltas from the same view.
      for (const event of projector.project(records)) {
        changes.push({ topic: event.topic, event });
      }
      return changes;
    },
  };
};

type WatchState = ReturnType<typeof createWatchState>;

export type BlockerAnswerConsumerResult =
  | { readonly ok: true; readonly recorded: number }
  | { readonly ok: false; readonly code: string };

/**
 * The blocker-answer resume-intent consumer (F-3; DEC-16; AC-F3-1).
 *
 * Reads durable answers and their questions, and records `resumeIntent` on the
 * lane execution record only when the question's lane has an active session.
 * The answer record itself is never rewritten and stays `applied: false`.
 */
export const createBlockerAnswerConsumer = (composition: {
  readonly store: StateStorePort;
  readonly newFenceToken: () => string;
  readonly nowIso: () => string;
}): (() => BlockerAnswerConsumerResult) => {
  return () => {
    const ledger = readBlockerLedger(composition.store);
    if (!ledger.ok) return { ok: false, code: ledger.error.code };
    const lanes = readDaemonLanes(composition.store);
    if (!lanes.ok) return { ok: false, code: "daemon.state-recovery-failed" };
    const latest = new Map<string, DaemonLaneRecord>();
    for (const lane of lanes.records) latest.set(lane.ref, lane);
    const questionById = new Map(ledger.value.questions.map((question) => [question.id, question]));
    let recorded = 0;
    for (const answer of ledger.value.answers) {
      const question = questionById.get(answer.questionId);
      if (question === undefined) continue;
      const lane = latest.get(question.lane);
      if (lane === undefined || lane.state !== "delivering" || lane.sessionId === undefined) {
        continue;
      }
      if (lane.resumeIntent?.questionId === answer.questionId) continue;
      const updated = recordResumeIntent(
        {
          store: composition.store,
          fenceToken: composition.newFenceToken(),
          nowIso: composition.nowIso,
        },
        lane,
        { questionId: answer.questionId, mode: answer.laneResume.mode },
      );
      if (updated !== undefined) {
        recorded += 1;
        latest.set(lane.ref, updated);
      }
    }
    return { ok: true, recorded };
  };
};

export const createDaemonCommandRuntime = (composition: DaemonComposition): CommandRuntime => {
  const clock = composition.clock ?? createNodeClock();
  const nowIso = composition.nowIso ?? clock.nowIso;
  const transport = composition.transport;
  const observedTransport: ControlTransport | undefined =
    transport === undefined
      ? undefined
      : {
          listen: (onConnection: (connection: ControlConnection) => void) =>
            transport.listen((connection) => {
              let logged = false;
              connection.onClose(() => {
                if (logged) return;
                logged = true;
                composition.logLine?.(`daemon: control connection closed id=${connection.id}`);
              });
              onConnection(connection);
            }),
          connect: transport.connect,
        };
  const composingPid = positivePid(composition.pid);
  const processPort = composition.processPort ?? createNodeProcessPort();
  const platform =
    composition.platform ??
    (process.platform === "darwin" ? "darwin" : process.platform === "win32" ? "win32" : "linux");
  const supervisorKind =
    composition.supervisorKind ??
    (platform === "linux" ? "systemd-user" : platform === "darwin" ? "launchd" : "windows-service");
  // The value the `<environmentName>` binding names. It is the composition's own
  // state directory unless a repository-scoped policy passes the host root, so a
  // re-entered child resolves the same project state root the parent did.
  const stateDirectoryBinding =
    composition.stateDirectoryEnvironmentValue ?? composition.stateDirectory;
  const scope = daemonScopeDigest(composition.stateDirectory);
  // GH-417 host-scoped service: the state service lock scope is the host root it
  // serves (the same value the service-main host-scoped lock writes), so daemon
  // composition recognises its own live service instead of a foreign root.
  const serviceScope = daemonScopeDigest(stateDirectoryBinding);
  // The unit's working directory: a project-scoped state root is derived from the
  // checkout, so the unit must run where the checkout identity resolves.
  const workingDirectory = composition.workingDirectory;
  const stateServiceEdge = createNodeServiceEdge();
  const serviceLockEdge = (() => {
    const copy: Record<string, unknown> = { ...stateServiceEdge };
    Reflect.deleteProperty(copy, "processStartTimeMs");
    return {
      ...(copy as unknown as StateServiceEdgePort),
      isProcessAlive: (pid: number) => processPort.isAlive(pid),
      ...(processPort.startTimeMs === undefined
        ? {}
        : { processStartTimeMs: (pid: number) => processPort.startTimeMs?.(pid) }),
    } satisfies StateServiceEdgePort;
  })();
  const stateServiceLockPath = `${stateDirectoryBinding}/${STATE_SERVICE_LOCK_NAME}`;
  type ServiceLockClassification =
    | { readonly kind: "none" }
    | { readonly kind: "stale"; readonly record: StateServiceLockRecord }
    | { readonly kind: "own"; readonly record: StateServiceLockRecord }
    | { readonly kind: "foreign"; readonly record: StateServiceLockRecord }
    | {
        readonly kind: "unknown";
        readonly record: StateServiceLockRecord;
        readonly cause: "identity-unobservable" | "scope-absent";
      };
  const classifyServiceLock = (): ServiceLockClassification => {
    const record = readStateServiceLock(serviceLockEdge, stateServiceLockPath);
    if (record === undefined) return { kind: "none" };
    const current = stateServiceAvailability(serviceLockEdge, stateServiceLockPath);
    if (!current.live || current.record === undefined) return { kind: "stale", record };
    if (current.identified !== true) {
      return { kind: "unknown", record: current.record, cause: "identity-unobservable" };
    }
    if (current.record.scope === undefined) {
      return { kind: "unknown", record: current.record, cause: "scope-absent" };
    }
    if (current.record.scope !== serviceScope) return { kind: "foreign", record: current.record };
    return { kind: "own", record: current.record };
  };
  const serviceLockConflictDetail = (
    conflict:
      | { readonly kind: "foreign"; readonly record: StateServiceLockRecord }
      | {
          readonly kind: "unknown";
          readonly record: StateServiceLockRecord;
          readonly cause: "identity-unobservable" | "scope-absent";
        },
  ): string => {
    const holder = `pid ${conflict.record.pid}, build ${conflict.record.buildId}`;
    if (conflict.kind === "foreign") {
      return (
        `the host state-service lock is held by a state service for another project root (${holder}); ` +
        "stop that project's daemon or run state service stop then retry"
      );
    }
    if (conflict.cause === "scope-absent") {
      return (
        `the host state-service lock is held by a state service whose project root cannot be identified (${holder}); ` +
        "run state service stop then retry"
      );
    }
    return (
      `the host state-service lock is held by a state service whose process identity cannot be established (${holder}); ` +
      "confirm the holder with the host's process tools, stop it by its pid, or remove " +
      `${stateServiceLockPath} once it is gone`
    );
  };
  const rawLiveServiceLock = (): StateServiceLockRecord | undefined => {
    const current = stateServiceAvailability(serviceLockEdge, stateServiceLockPath);
    return current.live ? current.record : undefined;
  };
  const probeStateServiceSocket = async (): Promise<
    { readonly ok: true; readonly root: string } | { readonly ok: false }
  > => {
    const probe = composition.stateServiceSocketProbe;
    if (probe === undefined) return { ok: false };
    try {
      const result = await probe();
      if (result.ok) return { ok: true, root: result.root };
      return { ok: false };
    } catch {
      return { ok: false };
    }
  };
  const probeOwnServiceReady = async (): Promise<boolean> => {
    const result = await probeStateServiceSocket();
    return result.ok && result.root === composition.stateDirectory;
  };
  const serviceReadyFor = async (buildId: string): Promise<boolean> => {
    const current = classifyServiceLock();
    if (current.kind !== "own" || current.record.buildId !== buildId) return false;
    return probeOwnServiceReady();
  };
  const diagnoseStateServiceStart = async (): Promise<{
    readonly code: string;
    readonly detail: string;
  }> => {
    const runtime = composition.stateServiceRuntime;
    if (runtime !== undefined) {
      try {
        const migrated = await runtime.migrate({ dryRun: true });
        if ("error" in migrated) {
          const summary = migrated.error.summary ?? migrated.error.code;
          const detail = summary.includes("state service migrate")
            ? migrated.error.code === "state.store.torn" && !summary.includes("state verify")
              ? `${summary}; run state verify and state salvage`
              : summary
            : `${summary}; run state service migrate once the cause is removed, or state verify and state salvage for an unverifiable store`;
          return { code: migrated.error.code, detail };
        }
      } catch {
        // Fall through to the generic named remedy.
      }
    }
    return {
      code: "state.service.unavailable",
      detail:
        "the state service exited before it became ready; run state service migrate once the cause " +
        "is removed (move a corrupt or foreign backup aside first), or state verify and state salvage",
    };
  };
  const waitStateServiceLockRelease = async (
    token: string,
    timeoutMs: number,
  ): Promise<boolean> => {
    const deadline = clock.nowMs() + timeoutMs;
    while (clock.nowMs() < deadline) {
      const current = rawLiveServiceLock();
      if (current === undefined || current.token !== token) return true;
      await clock.sleep(SERVICE_POLL_MS);
    }
    const current = rawLiveServiceLock();
    return current === undefined || current.token !== token;
  };
  const stopStateServiceLock = async (
    lock: StateServiceLockRecord,
  ): Promise<
    { readonly ok: true } | { readonly ok: false; readonly code: string; readonly detail: string }
  > => {
    const signalled = processPort.signal(lock.pid, "SIGTERM");
    if (!signalled.ok) {
      return {
        ok: false,
        code: "state.service.unavailable",
        detail: `the state service lock holder pid ${lock.pid} could not be signalled; run state service stop then retry`,
      };
    }
    const released = await waitStateServiceLockRelease(lock.token, SERVICE_STOP_TIMEOUT_MS);
    if (!released) {
      return {
        ok: false,
        code: "state.lock.busy",
        detail: `the state service lock held by pid ${lock.pid} did not release after SIGTERM; run state service stop then retry`,
      };
    }
    return { ok: true };
  };
  const markStateServiceEnsured = (): { readonly ok: true } => {
    composition.rebindStateStore?.();
    return { ok: true };
  };
  const stateServiceLifecycle =
    composition.stateServiceRuntime !== undefined &&
    composition.stateServiceSocketProbe !== undefined &&
    composition.buildId !== undefined &&
    (composition.daemonEntry ?? composition.binary).trim().length > 0
      ? {
          ensure: async (
            buildId: string,
          ): Promise<
            | { readonly ok: true }
            | { readonly ok: false; readonly code: string; readonly detail: string }
          > => {
            const existing = classifyServiceLock();
            if (existing.kind === "foreign" || existing.kind === "unknown") {
              return {
                ok: false,
                code: "state.lock.busy",
                detail: serviceLockConflictDetail(existing),
              };
            }
            if (existing.kind === "own" && existing.record.buildId === buildId) {
              const deadline = clock.nowMs() + SERVICE_START_TIMEOUT_MS;
              for (;;) {
                if (await serviceReadyFor(buildId)) return markStateServiceEnsured();
                if (clock.nowMs() >= deadline) {
                  return {
                    ok: false,
                    code: "state.service.unavailable",
                    detail:
                      `the state service (pid ${existing.record.pid}, build ${buildId}) holds a live lock ` +
                      "but does not answer; run state service stop then retry",
                  };
                }
                await clock.sleep(SERVICE_POLL_MS);
              }
            }
            if (existing.kind === "own") {
              const stopped = await stopStateServiceLock(existing.record);
              if (!stopped.ok) return stopped;
              const lingering = rawLiveServiceLock();
              if (lingering !== undefined) {
                return {
                  ok: false,
                  code: "state.lock.busy",
                  detail: `a live state service lock remains (pid ${lingering.pid}); run state service stop then retry`,
                };
              }
            }
            const spawnEnvironment =
              composition.reentryEnvironment === undefined
                ? { [composition.environmentName]: stateDirectoryBinding }
                : {
                    ...composition.reentryEnvironment,
                    [composition.environmentName]: stateDirectoryBinding,
                  };
            const serviceEntry = composition.daemonEntry ?? composition.binary;
            const spawned = processPort.spawnDetached({
              entry: serviceEntry,
              args: ["state", "service", "start", "--foreground"],
              environment: spawnEnvironment,
              ...(workingDirectory === undefined ? {} : { cwd: workingDirectory }),
            });
            if (spawned.pid === undefined) {
              const diagnosis = await diagnoseStateServiceStart();
              return { ok: false, code: diagnosis.code, detail: diagnosis.detail };
            }
            const spawnedPid = spawned.pid;
            let sawLiveLock = false;
            for (;;) {
              const current = classifyServiceLock();
              if (current.kind === "own") sawLiveLock = true;
              if (current.kind === "foreign" || current.kind === "unknown") {
                return {
                  ok: false,
                  code: "state.lock.busy",
                  detail: serviceLockConflictDetail(current),
                };
              }
              if (!processPort.isAlive(spawnedPid)) {
                const diagnosis = await diagnoseStateServiceStart();
                return { ok: false, code: diagnosis.code, detail: diagnosis.detail };
              }
              if ((current.kind === "none" || current.kind === "stale") && sawLiveLock) {
                const diagnosis = await diagnoseStateServiceStart();
                return { ok: false, code: diagnosis.code, detail: diagnosis.detail };
              }
              if (current.kind === "own" && current.record.buildId === buildId) {
                if (await probeOwnServiceReady()) return markStateServiceEnsured();
              }
              await clock.sleep(SERVICE_POLL_MS);
            }
          },
          stop: async (): Promise<
            | { readonly ok: true }
            | { readonly ok: false; readonly code: string; readonly detail: string }
          > => {
            const current = classifyServiceLock();
            if (current.kind === "none" || current.kind === "stale") return { ok: true };
            if (current.kind === "foreign" || current.kind === "unknown") {
              return {
                ok: false,
                code: "state.lock.busy",
                detail: `left the state service running: ${serviceLockConflictDetail(current)}`,
              };
            }
            return stopStateServiceLock(current.record);
          },
        }
      : undefined;
  /**
   * The composed platform supervisor. The user configuration root is resolved
   * ONCE by the composing layer (`production.ts`): an absolute non-empty
   * `XDG_CONFIG_HOME` wins, else `<home>/.config` only when a home exists, else
   * the root is unresolvable and BOTH `install` and `uninstall` are replaced by
   * the delivered `config.value.invalid` refusal there, before any adapter is
   * constructed (AC-F7-2, GH-286 NF-7). A composition that supplies no
   * configuration root keeps the delivered adapter construction, which is the
   * GH-238 composition contract.
   */
  const composedSupervisor = (): SupervisorPort =>
    composition.supervisor ??
    createSupervisorAdapter({
      platform,
      configDirectory: composition.supervisorConfigDirectory ?? composition.stateDirectory,
      unit: composition.unit,
      scope,
      environmentName: composition.environmentName,
      stateDirectory: stateDirectoryBinding,
    });
  const runtimeHolder: { current?: ReturnType<typeof createDaemonRuntime> } = {};
  const recovery = createRecovery(composition);
  const blockerAnswers = createBlockerAnswerConsumer({
    store: composition.store,
    newFenceToken: composition.newFenceToken,
    nowIso,
  });
  const watchState = createWatchState(composition.store);
  const laneExecutor =
    composition.executor ??
    (composition.lane === undefined
      ? undefined
      : createLaneExecutor({
          session: withLaneOutputPaths(composition.lane.session, {
            familyRoot:
              composition.lane.dispatchLogFamilyRoot ??
              dispatchLogsFamilyRoot(composition.stateDirectory, "default"),
            nowIso,
          }),
          planner: createLaneLaunchPlanner({
            declaredEnvironment: composition.lane.declaredEnvironment,
            lifecyclePrompt: composition.lane.lifecyclePrompt,
          }),
          descriptor: composition.lane.descriptor,
        }));
  /**
   * GH-421: the peak-pause watch runs in supervise-only mode too, so a
   * composition that mounts `supervision.peakPause` without a lane executor
   * still supervises its lanes. The unavailable executor keeps the cycle's
   * supervise-only verdict: no claim, no start, no launch.
   */
  const unavailableExecutor: LaneExecutorPort = {
    availability: () => ({ available: false, reason: "lane-executor-unavailable" }),
    start: async () => undefined,
    observe: async () => ({ observable: false, progress: "unknown", done: false }),
    collect: async () => ({ ok: false }),
    resume: async () => false,
  };
  const supervisionExecutor =
    laneExecutor ??
    (composition.supervision?.peakPause === undefined ? undefined : unavailableExecutor);
  const supervise =
    supervisionExecutor === undefined
      ? undefined
      : async () =>
          runSupervisionCycle({
            store: composition.store,
            fenceToken: composition.newFenceToken(),
            ports: {
              executor: supervisionExecutor,
              nextAction: composition.supervision?.nextAction ?? (() => undefined),
              claim:
                composition.supervision?.claim ??
                (() => ({ ok: false as const, code: "queue.precondition.unmet" })),
              release: composition.supervision?.release ?? (() => false),
              // GH-294 F-1: the claim path's first admission predicate —
              // before the claim (OQ-TP-4), with the one-shot path's
              // refusal identities and recordless discipline.
              ...(composition.supervision?.nominate === undefined
                ? {}
                : { nominate: composition.supervision.nominate }),
              ...(composition.supervision?.peakPause === undefined
                ? {}
                : { peakPause: composition.supervision.peakPause }),
              nowIso,
              launchIdentity: {
                newLaunchToken: () => `launch-${composition.newFenceToken()}`,
                root: composition.stateDirectory,
                ...(processPort.startTimeMs === undefined
                  ? {}
                  : {
                      processStartTimeMs: (pid: number) => processPort.startTimeMs?.(pid),
                    }),
              },
              ...(composition.lane === undefined
                ? {}
                : {
                    onCollected: async ({ action, lane, handle, collected }) => {
                      const laneComposition = composition.lane;
                      if (laneComposition === undefined) return;
                      const evidence = await laneComposition.collectEvidence(handle);
                      if (evidence === undefined) return;
                      const reads = await laneComposition.readTruth();
                      recordDaemonDispatchResult({
                        store: composition.store,
                        fenceToken: composition.newFenceToken(),
                        ref: action.ref,
                        repository: laneComposition.repository,
                        sessionId: handle.sessionId,
                        spawnOrdinal: lane.spawnOrdinal,
                        harnessKind: handle.harnessKind as HarnessKind,
                        evidenceClass:
                          laneComposition.evidenceClass ?? DISPATCH_DEFAULT_EVIDENCE_CLASS,
                        handoverState: laneComposition.handoverState,
                        evidence,
                        collected,
                        reads,
                        nowIso: nowIso(),
                        newDivergenceId: () => `DIV-${action.ref}-${handle.sessionId}`,
                      });
                    },
                  }),
              admitRestart: ({ action, lane }) => {
                const read = recovery.readRestarts(action.ref);
                if (!read.ok) return { outcome: "unevaluable" as const, code: read.code };
                const verdict = evaluateRestartBudget({
                  workItemRef: action.ref,
                  bound: composition.restartBound,
                  records: read.records,
                });
                if (verdict.outcome === "admit") {
                  const appended = recovery.appendRestart({
                    schemaId: "delivery.economics.restart.v1",
                    workItemRef: action.ref,
                    runId: lane.sessionId ?? "daemon-liveness",
                    sessionId: lane.sessionId ?? action.ref,
                    ordinal: verdict.nextOrdinal,
                    reason: "watchdog.liveness-stalled",
                    recordedAt: nowIso(),
                  });
                  return appended.ok
                    ? { outcome: "admitted" as const, ordinal: verdict.nextOrdinal }
                    : { outcome: "unevaluable" as const, code: appended.code };
                }
                if (verdict.outcome === "refuse-budget") {
                  recovery.ensureExhaustion({
                    schemaId: "delivery.economics.exhaustion.v1",
                    workItemRef: action.ref,
                    runId: lane.sessionId ?? "daemon-liveness",
                    reason: "dispatch.restart-budget-exceeded",
                    restarts: verdict.count,
                    historyRef: `economics/${action.ref}`,
                    terminal: true,
                    options: [...ECONOMICS_EXHAUSTION_OPTIONS],
                    recordedAt: nowIso(),
                  });
                  recovery.raiseQuestion({
                    ref: action.ref,
                    reason: "restart-budget-exhausted",
                    restarts: verdict.count,
                  });
                  return { outcome: "refused" as const, code: verdict.code };
                }
                return { outcome: "unevaluable" as const, code: verdict.code };
              },
            },
          });
  const mergeCodePath: "absent" | "present" =
    composition.mergeCodePath ?? (composition.landingPass === undefined ? "absent" : "present");
  const providerObservation = (() => {
    const duty = composition.providerObservation;
    if (duty === undefined) return undefined;
    if (typeof duty === "function") return async () => await duty();
    return async () => {
      const resolved = duty.resolve();
      if (resolved === undefined) return { ok: true as const, skipped: true as const };
      const refresher = createProviderObservationRefresher({
        clock: { nowMs: clock.nowMs },
        credentialPort: resolved.credentialPort,
        transport: resolved.transport,
        mappings: resolved.mappings,
        stateStore: composition.store,
        newFenceToken: composition.newFenceToken,
      });
      return await refresher.refresh({
        profiles: resolved.profiles,
        credentials: resolved.credentials,
      });
    };
  })();
  const runtime =
    composition.runtime ??
    createDaemonRuntime({
      store: composition.store,
      lock: composition.lock,
      clock,
      settings: composition.settings,
      restartBound: composition.restartBound,
      recover: recovery,
      newFenceToken: composition.newFenceToken,
      newLockToken: composition.newLockToken,
      newInstanceId: composition.newInstanceId,
      ...(composingPid === undefined ? {} : { pid: composingPid }),
      ...(composition.wake === undefined ? {} : { wake: composition.wake }),
      ...(composition.executor === undefined ? {} : { executor: composition.executor }),
      ...(supervise === undefined ? {} : { supervision: supervise }),
      ...(composition.parkRecovery === undefined ? {} : { parkRecovery: composition.parkRecovery }),
      ...(composition.takePauseDisclosureWarnings === undefined
        ? {}
        : { takePauseDisclosureWarnings: composition.takePauseDisclosureWarnings }),
      ...(composition.logLine === undefined ? {} : { logLine: composition.logLine }),
      evidence: (lane) => {
        const identity = lane.executionIdentity;
        if (identity?.processGroupId === undefined) return {};
        // GH-417 AC-09: a re-presented launch has no production producer in
        // this change. External harness sessions expose no callback or marker
        // channel for a lane to present its launch token again, and a record
        // the launcher writes itself would be self-vouching rather than a
        // presentation by the lane. Production therefore recognises survivors
        // by the launcher's process-group census only; a lane without census
        // evidence stays parked with its capacity quarantined.
        const census = processPort.processGroupCensus?.(identity.processGroupId);
        const base = census === undefined ? {} : { census };
        // GH-417 AC-10: the installed service manager's report that the unit
        // process is gone is process-release evidence, used only when the
        // recorded leader is no longer alive so a preserved lane is never
        // released while it still runs.
        const supervisor = composedSupervisor();
        const inspection = supervisor.inspect();
        if (
          inspection.supported &&
          inspection.descriptor.installed &&
          supervisor.reportProcessGone !== undefined &&
          !processPort.isAlive(identity.processGroupId)
        ) {
          const reported = supervisor.reportProcessGone({
            unit: composition.unit,
            pid: identity.processGroupId,
            processGroupId: identity.processGroupId,
          });
          if (reported.ok && reported.gone) {
            return {
              ...base,
              serviceManagerReport: {
                confirmedGone: true,
                ...(reported.detail === undefined ? {} : { detail: reported.detail }),
              },
            };
          }
        }
        return base;
      },
      ...(composition.livenessIntervalMs === undefined
        ? {}
        : { livenessIntervalMs: composition.livenessIntervalMs }),
      ...(composition.processBlockerAnswers === false
        ? {}
        : { processBlockerAnswers: blockerAnswers }),
      ...(composition.detectEffects === undefined
        ? composition.effects === undefined
          ? {}
          : {
              detectEffects: () =>
                detectDaemonEffects({ ...composition.effects!, nowIso: nowIso() }),
            }
        : { detectEffects: composition.detectEffects }),
      ...(composition.landingPass === undefined
        ? {}
        : { landingPass: async () => await composition.landingPass?.() }),
      ...(providerObservation === undefined ? {} : { providerObservation }),
      ...(composition.buildId === undefined ? {} : { buildId: composition.buildId }),
      ...(stateServiceLifecycle === undefined ? {} : { stateService: stateServiceLifecycle }),
      openServer: async () => {
        if (observedTransport === undefined) {
          throw new Error("transport-not-composed");
        }
        const server = createControlServer({
          transport: observedTransport,
          clock,
          handlers: controlHandlers(composition, clock, runtimeHolder, watchState),
          subscriptionBuffer: composition.settings.subscriptionBuffer,
          responseTimeoutMs: composition.settings.responseTimeoutMs,
          stateChanges: watchState.changes,
        });
        await server.start();
        return server;
      },
    });
  runtimeHolder.current = runtime;

  const socket = (reachable: boolean) => ({
    path: composition.socketPath ?? composition.settings.socketPath,
    transport: composition.settings.transport,
    reachable,
  });

  let probeOrdinal = 0;
  const probe = async (): Promise<{ readonly reachable: boolean; readonly code?: string }> => {
    if (composition.transport === undefined) return { reachable: false };
    let connection: Awaited<ReturnType<ControlTransport["connect"]>>;
    try {
      connection = await composition.transport.connect();
    } catch {
      return { reachable: false };
    }
    try {
      probeOrdinal += 1;
      const id = `probe-${probeOrdinal}`;
      let response: unknown;
      let failureCode: string | undefined;
      let settle: (() => void) | undefined;
      const received = new Promise<void>((resolve) => {
        settle = resolve;
        connection.onLine((line) => {
          const decoded = decodeControlLine(line);
          if (!decoded.ok) {
            failureCode = decoded.code;
            resolve();
            return;
          }
          const frame = decoded.frame;
          if (!("id" in frame) || frame.id !== id) return;
          if (frame.kind === "response") {
            response = frame.data;
            resolve();
          } else if (frame.kind === "error") {
            failureCode = frame.error.code;
            resolve();
          }
        });
        connection.onClose(() => resolve());
      });
      const sendFrame = connection.write;
      sendFrame(
        encodeControlFrame({
          v: CONTROL_PROTOCOL_CURRENT,
          kind: "request",
          type: "status",
          id,
          payload: {},
          callerPrincipal: LOCAL_CALLER_PRINCIPAL,
        } as never),
      );
      const timedOut = await Promise.race([
        received.then(() => false),
        clock.sleep(composition.settings.responseTimeoutMs).then(() => true),
      ]);
      if (timedOut) {
        settle?.();
        return { reachable: false, code: "daemon.socket-unreachable" };
      }
      if (response !== undefined) return { reachable: true };
      return {
        reachable: false,
        ...(failureCode === undefined ? {} : { code: failureCode }),
      };
    } finally {
      connection.close();
    }
  };

  const currentMode = (): DaemonStartMode => {
    const active = runtime.state();
    if (active !== undefined) return active.mode;
    return composition.executor?.availability().available === true ? "resident" : "supervise-only";
  };

  const startData = (state: NonNullable<ReturnType<typeof runtime.state>>): DaemonStartData => {
    const { instance } = state;
    return {
      instance: {
        instanceId: instance.instanceId,
        pid: instance.pid,
        scope: instance.scope,
        acquiredAt: instance.acquiredAt,
        mode: state.mode,
      },
      reconciliation: state.reconciliation,
      socket: socket(state.socketReachable),
      heartbeat: { intervalMs: composition.settings.heartbeatIntervalMs, ageMs: 0 },
      supervisor: supervisorDescriptor({
        kind: supervisorKind,
        unit: composition.unit,
        scope,
        installed: false,
        linger: false,
      }),
      degraded: [...state.degraded],
    };
  };

  const statusOf = async ({ live }: { readonly live: boolean }) => {
    const probed = await probe();
    const read = readDaemonStatus({
      store: composition.store,
      nowMs: clock.nowMs(),
      heartbeatIntervalMs: composition.settings.heartbeatIntervalMs,
      lockStalenessMs: composition.settings.lockStalenessMs,
      socket: socket(probed.reachable),
      supervisor: supervisorDescriptor({
        kind: supervisorKind,
        unit: composition.unit,
        scope,
        installed: false,
        linger: false,
      }),
      mergeCodePath: mergeCodePath,
      degraded: runtime.state()?.degraded ?? [],
      mode: currentMode(),
    });
    if (!read.ok) {
      if (read.code === "state.service.unavailable") {
        return failure("state.service.unavailable", read.path);
      }
      // The folded status read wraps a store refusal as its generic code; read
      // the instance directly once on failure so a live unavailable service
      // keeps its declared code, holder detail and remedy (GH-542 D-1.8).
      const instance = readDaemonInstance(composition.store);
      if (!instance.ok && instance.code === "state.service.unavailable") {
        return failure("state.service.unavailable", instance.path);
      }
      return failure("daemon.state-recovery-failed", read.path);
    }
    if (!live) return { data: { ...read.data, live: false } };
    if (!probed.reachable) return failure("daemon.socket-unreachable");
    if (read.data.heartbeat.state !== DAEMON_HEARTBEAT_STATES[0]) {
      return failure("daemon.heartbeat-stale");
    }
    return { data: { ...read.data, live: true } };
  };

  return {
    start: async ({ foreground }) => {
      if (!foreground && composition.daemonEntry !== undefined) {
        // The state binding is written last and stays authoritative: a forwarded
        // look-alike of the same variable can never win. An absent re-entry input
        // keeps the delivered single-variable spawn byte-identical.
        const spawnEnvironment =
          composition.reentryEnvironment === undefined
            ? { [composition.environmentName]: stateDirectoryBinding }
            : {
                ...composition.reentryEnvironment,
                [composition.environmentName]: stateDirectoryBinding,
              };
        // Read the durable record set BEFORE spawning, so the readiness poll can
        // only accept an acquisition this spawn produced. A live pre-spawn
        // acquisition is refused as `daemon.already-running` with nothing
        // spawned, naming the holder's instance, process, acquisition time, and
        // heartbeat age; a stale one is left for the child's takeover to replace.
        const beforeSpawn = readDaemonInstance(composition.store);
        const previous = beforeSpawn.ok ? beforeSpawn.latest : undefined;
        if (previous !== undefined) {
          const live = liveHolder(
            previous,
            readDaemonHeartbeat(composition.store),
            clock.nowMs(),
            composition.settings.lockStalenessMs,
          );
          if (live !== undefined) {
            return failure(
              "daemon.already-running",
              `instance=${previous.instanceId} pid=${previous.pid} acquired_at=${previous.acquiredAt} heartbeat_at=${live.beatAt} heartbeat_age_ms=${live.ageMs}`,
            );
          }
        }
        if (stateServiceLifecycle !== undefined) {
          const ensured = await stateServiceLifecycle.ensure(composition.buildId ?? "");
          if (!ensured.ok) {
            return failure(ensured.code, ensured.detail);
          }
        }
        const spawnMs = clock.nowMs();
        const spawned = processPort.spawnDetached({
          entry: composition.daemonEntry,
          args: ["daemon", "start", "--foreground"],
          environment: spawnEnvironment,
          ...(workingDirectory === undefined ? {} : { cwd: workingDirectory }),
        });
        if (spawned.pid === undefined) return failure("daemon.state-recovery-failed");
        const previousInstanceId = previous?.instanceId;
        // The detached child is the same daemon runtime whose liveness horizon
        // is its composed staleness bound: window its startup from the child
        // lifecycle settings before settling it.
        const detachedWindowMs = Math.max(
          composition.settings.heartbeatIntervalMs,
          composition.settings.lockStalenessMs,
        );
        const detachedWindowAttempts = Math.max(1, Math.ceil(detachedWindowMs / SERVICE_POLL_MS));
        for (let attempt = 0; attempt < detachedWindowAttempts; attempt += 1) {
          await clock.sleep(SERVICE_POLL_MS, { cancelled: () => false });
          if (!processPort.isAlive(spawned.pid)) break;
          const instance = readDaemonInstance(composition.store);
          const accepted = instance.ok ? instance.latest : undefined;
          if (accepted !== undefined && isOwnAcquisition(accepted, previousInstanceId, spawnMs)) {
            const state = runtime.state();
            if (state !== undefined) return { data: startData(state) };
            const heartbeat = readDaemonHeartbeat(composition.store);
            const reports = readDaemonStatus({
              store: composition.store,
              nowMs: clock.nowMs(),
              heartbeatIntervalMs: composition.settings.heartbeatIntervalMs,
              lockStalenessMs: composition.settings.lockStalenessMs,
              socket: socket(true),
              supervisor: supervisorDescriptor({
                kind: supervisorKind,
                unit: composition.unit,
                scope,
                installed: false,
                linger: false,
              }),
              mergeCodePath: mergeCodePath,
              degraded: [],
            });
            if (reports.ok && reports.data.instance !== null) {
              const mode = currentMode();
              return {
                data: {
                  instance: { ...reports.data.instance, mode },
                  reconciliation: reports.data.reconciliation ?? {
                    schema: "delivery.daemon.reconciliation.v1",
                    instanceId: accepted.instanceId,
                    queue: { entries: 0, edges: 0, parks: 0 },
                    lanes: [],
                    duplicates: 0,
                    questions: [],
                    startedAt:
                      heartbeat.ok && heartbeat.latest !== undefined
                        ? heartbeat.latest.beatAt
                        : nowIso(),
                    completedAt: nowIso(),
                    truncated: false,
                    recordedAt: nowIso(),
                  },
                  socket: socket(true),
                  heartbeat: {
                    intervalMs: composition.settings.heartbeatIntervalMs,
                    ageMs: reports.data.heartbeat.ageMs,
                  },
                  supervisor: reports.data.supervisor,
                  degraded: reports.data.degraded,
                },
              };
            }
          }
        }
        // Settle the child on expiry: one SIGTERM to the child daemon's own
        // pid, then wait within the stop bound for its drain stop to exit; no
        // escalation past SIGTERM.
        if (processPort.isAlive(spawned.pid)) {
          processPort.signal(spawned.pid, "SIGTERM");
          const settleDeadline = clock.nowMs() + SERVICE_STOP_TIMEOUT_MS;
          while (processPort.isAlive(spawned.pid) && clock.nowMs() < settleDeadline) {
            await clock.sleep(SERVICE_POLL_MS, { cancelled: () => false });
          }
        }
        return failure("daemon.state-recovery-failed", "resident-readiness-timeout");
      }
      const host = composition.signalHost;
      if (foreground !== true || host === undefined) {
        const started = await runtime.start({ foreground });
        if (!started.ok) return failure(started.code, started.detail);
        return { data: startData(started.state) };
      }
      // The signal-owned foreground lifetime (DM-2, AC-F2-4..AC-F2-9, NF3-3):
      // the readiness snapshot is captured at start and returned at exit; the
      // first signal selects the stop mode; both listeners are removed in a
      // `finally`; cancellation precedes the release append because
      // `runtime.stop` cancels the loop before it appends.
      //
      // Both listeners are installed BEFORE `runtime.start` because the durable
      // `acquired` record it appends is the readiness point a cross-process
      // `daemon stop` observes: installing them after start left a window in
      // which an immediate stop hit the default terminate, leaving a stale lock
      // and no release record. A signal delivered while start is still running
      // is buffered here (the mode is recorded, no stop is entered) and applied
      // as soon as the loop is running, so an immediate stop always lands as a
      // `released`/`draining` outcome.
      let stopMode: DaemonStopMode | undefined;
      let stopFailure: { readonly code: string; readonly detail?: string } | undefined;
      let settle: (() => void) | undefined;
      const settled = new Promise<void>((resolve) => {
        settle = resolve;
      });
      let startSettled = false;
      const beginStop = (mode: DaemonStopMode): void => {
        void runtime.stop(mode).then((outcome) => {
          if (!outcome.ok) {
            stopFailure =
              outcome.detail === undefined
                ? { code: outcome.code }
                : { code: outcome.code, detail: outcome.detail };
          }
          settle?.();
        });
      };
      const request = (mode: DaemonStopMode): void => {
        if (stopMode !== undefined) return;
        stopMode = mode;
        if (!startSettled) return;
        beginStop(mode);
      };
      const onInterrupt = (): void => request("immediate");
      const onTerminate = (): void => request("drain");
      host.once("SIGINT", onInterrupt);
      host.once("SIGTERM", onTerminate);
      let started: Awaited<ReturnType<typeof runtime.start>>;
      try {
        started = await runtime.start({ foreground });
      } catch (error) {
        host.removeListener("SIGINT", onInterrupt);
        host.removeListener("SIGTERM", onTerminate);
        throw error;
      }
      if (!started.ok) {
        host.removeListener("SIGINT", onInterrupt);
        host.removeListener("SIGTERM", onTerminate);
        return failure(started.code, started.detail);
      }
      const snapshot = startData(started.state);
      try {
        // The loop starts before a buffered stop is applied: `runtime.stop`
        // clears the cancellation flag synchronously, so cancelling first and
        // starting the loop afterwards would leave the loop uncancelled.
        const loop = runtime.loop();
        startSettled = true;
        if (stopMode !== undefined) beginStop(stopMode);
        await settled;
        await loop;
      } finally {
        host.removeListener("SIGINT", onInterrupt);
        host.removeListener("SIGTERM", onTerminate);
      }
      if (stopFailure !== undefined) return failure(stopFailure.code, stopFailure.detail);
      return { data: snapshot };
    },
    stop: async ({ mode }) => {
      const active = runtime.state();
      if (active !== undefined) {
        const stopped = await runtime.stop(mode);
        if (!stopped.ok) return failure(stopped.code, stopped.detail);
        const status = await statusOf({ live: false });
        const statusData = "data" in status ? status.data : undefined;
        return {
          data: {
            result: stopped.result === "draining" ? "draining" : "stopped",
            instance: statusData?.instance ?? null,
            detachedLanes: stopped.detachedLanes,
            degraded: [],
          },
        };
      }
      const instance = readDaemonInstance(composition.store);
      if (!instance.ok) {
        return instance.code === "state.service.unavailable"
          ? failure("state.service.unavailable", instance.path)
          : failure("daemon.state-recovery-failed");
      }
      const latest: DaemonInstanceRecord | undefined = instance.latest;
      if (
        latest === undefined ||
        latest.operation === "released" ||
        latest.operation === "immediate-stop"
      ) {
        return { data: { result: "noop", instance: null, detachedLanes: [], degraded: [] } };
      }
      // Fail closed on a record that cannot name a process: only a positive
      // integer pid is addressed, and a non-integer, zero, or negative value
      // refuses before any signal call (AC-F6-2, AC-F6-3, NFR-8).
      if (!Number.isInteger(latest.pid) || latest.pid <= 0) {
        return failure("daemon.state-recovery-failed", "recorded-pid-invalid");
      }
      // Capture the lanes a drain stop is expected to record detached before
      // the signal, so the wait below can confirm those exact lanes became
      // detached instead of guessing from unrelated durable records.
      const deliveringBefore: string[] = [];
      if (mode === "drain") {
        const lanesBefore = readDaemonLanes(composition.store);
        if (lanesBefore.ok) {
          for (const lane of lanesBefore.records) {
            if (lane.state === "delivering") deliveringBefore.push(lane.ref);
          }
        }
      }
      const signalled = processPort.signal(latest.pid, mode === "drain" ? "SIGTERM" : "SIGINT");
      if (!signalled.ok) return failure("daemon.state-recovery-failed", signalled.detail);
      // Wait for the daemon's own terminal release record and, on drain, the
      // lanes it recorded detached, within the bounded stop timeout. Only
      // durable evidence counts: a timeout is a typed failure and signals no
      // lane, releases no capacity and claims no detach it did not read.
      //
      // The daemon stops the resident state service after it appends the
      // release, so a socket-backed store can become unavailable mid-wait even
      // though the terminal records are durable. Read through a fresh offline
      // JSONL store over the same identity when the primary read fails, so the
      // stop observes durable evidence instead of timing out on a dead socket.
      let offlineEvidenceStore: StateStorePort | undefined;
      let offlineEvidenceOpened = false;
      const offlineEvidence = (): StateStorePort | undefined => {
        if (offlineEvidenceOpened) return offlineEvidenceStore;
        offlineEvidenceOpened = true;
        try {
          offlineEvidenceStore = createStateStore(composition.store.identity, {
            driver: "jsonl",
            edge: createNodeStateEdge(),
          });
        } catch {
          offlineEvidenceStore = undefined;
        }
        return offlineEvidenceStore;
      };
      const readStopInstance = () => {
        try {
          const current = readDaemonInstance(composition.store);
          if (current.ok) return current;
        } catch {
          // Fall through to the durable offline read below.
        }
        const offline = offlineEvidence();
        if (offline === undefined) return undefined;
        try {
          return readDaemonInstance(offline);
        } catch {
          return undefined;
        }
      };
      const readStopLanes = () => {
        try {
          const current = readDaemonLanes(composition.store);
          if (current.ok) return current;
        } catch {
          // Fall through to the durable offline read below.
        }
        const offline = offlineEvidence();
        if (offline === undefined) return undefined;
        try {
          return readDaemonLanes(offline);
        } catch {
          return undefined;
        }
      };
      const releaseDeadline = clock.nowMs() + SERVICE_STOP_TIMEOUT_MS;
      const stopEvidenceVisible = ():
        | { readonly released: DaemonInstanceRecord; readonly detachedLanes: readonly string[] }
        | undefined => {
        const current = readStopInstance();
        if (current === undefined || !current.ok || current.latest === undefined) return undefined;
        const released = current.latest;
        if (released.instanceId !== latest.instanceId) return undefined;
        if (released.operation !== "released" && released.operation !== "immediate-stop") {
          return undefined;
        }
        if (mode !== "drain") return { released, detachedLanes: [] };
        const lanesNow = readStopLanes();
        if (lanesNow === undefined || !lanesNow.ok) return undefined;
        const latestByRef = new Map<string, DaemonLaneRecord>();
        for (const lane of lanesNow.records) latestByRef.set(lane.ref, lane);
        if (!deliveringBefore.every((ref) => latestByRef.get(ref)?.state === "detached")) {
          return undefined;
        }
        return { released, detachedLanes: deliveringBefore };
      };
      let visible = stopEvidenceVisible();
      while (visible === undefined && clock.nowMs() < releaseDeadline) {
        await clock.sleep(SERVICE_POLL_MS, { cancelled: () => false });
        visible = stopEvidenceVisible();
      }
      if (visible === undefined) {
        return failure("daemon.state-recovery-failed", `missing-release:${latest.instanceId}`);
      }
      return {
        data: {
          result: mode === "drain" ? "draining" : "stopped",
          instance: {
            instanceId: visible.released.instanceId,
            pid: visible.released.pid,
            scope: visible.released.scope,
            acquiredAt: visible.released.acquiredAt,
            mode: currentMode(),
          },
          detachedLanes: [...visible.detachedLanes],
          degraded: [],
        },
      };
    },
    status: statusOf,
    loop: () => runtime.loop(),
    install: async () => {
      const supervisor = composedSupervisor();
      // One inspection per install: the delivered unsupported classification
      // wins first, and the same inspection is carried into the install call, so
      // a platform with no adapter never reaches the entry-path guard.
      const inspection = supervisor.inspect();
      if (!inspection.supported) {
        return failure(
          "daemon.supervisor-unsupported",
          [inspection.platform, `no ${inspection.kind} adapter`].join(" "),
        );
      }
      // The refusal keys on entry-path absence only: `binary` is a required
      // composition field, so it can never be the cause. A resolvable state
      // directory with no composed entry path refuses before any rendering, so
      // no unit is ever written with an empty `ExecStart` (AC-F7-5).
      if (composition.daemonEntry === undefined || composition.daemonEntry.length === 0) {
        return failure("daemon.state-recovery-failed", "entry-path-absent");
      }
      const installed = supervisor.install({
        unit: composition.unit,
        scope,
        stateDirectory: stateDirectoryBinding,
        binary: composition.binary,
        environmentName: composition.environmentName,
        ...(workingDirectory === undefined ? {} : { workingDirectory }),
        enableLinger: true,
      });
      if (installed.ok) {
        return {
          data: { result: "installed", supervisor: installed.descriptor, degraded: [] },
        };
      }
      const summary = [installed.platform, installed.detail]
        .filter((part) => part !== undefined)
        .join(" ");
      return failure(installed.code, summary.length === 0 ? undefined : summary);
    },
    uninstall: async () => {
      // The configuration-root decision is the composing layer's: an
      // unresolvable root replaces this handler with the delivered
      // `config.value.invalid` refusal, so the state directory is never
      // substituted for the user configuration root (AC-F7-2, NF-7).
      const removed = uninstallSupervisor(composedSupervisor(), composition.unit);
      return removed.ok ? { data: removed.data } : failure(removed.code, removed.detail);
    },
  };
};

const createRecovery = (composition: DaemonComposition): DaemonRecoveryPort => ({
  readRestarts: (workItemRef) => {
    const read = readEconomicsRecords(composition.store, workItemRef);
    if (!read.ok) return { ok: false, code: read.code };
    return { ok: true, records: read.restarts };
  },
  appendRestart: (record) => {
    const appended = appendEconomicsRestartEvent(
      composition.store,
      composition.newFenceToken(),
      record,
    );
    return appended.ok
      ? { ok: true, appended: appended.appended, record: appended.record }
      : { ok: false, code: appended.code };
  },
  ensureExhaustion: (record) => {
    const ensured = ensureEconomicsExhaustionRecord(
      composition.store,
      composition.newFenceToken(),
      record,
    );
    return ensured.ok
      ? { ok: true, appended: ensured.appended, record: ensured.record }
      : { ok: false, code: ensured.code };
  },
  raiseQuestion: (input) => {
    const questionId = `daemon-restart-${input.ref}`;
    const appended = appendBlockerQuestion(composition.store, {
      fenceToken: composition.newFenceToken(),
      record: {
        schemaId: "delivery.blocker.question.v1",
        id: questionId,
        type: "decision-needed",
        audience: "owner",
        lane: input.ref,
        ref: input.ref,
        question: `Restart budget exhausted for ${input.ref}; choose a recovery option.`,
        options: [...ECONOMICS_EXHAUSTION_OPTIONS],
        askedAt: (composition.nowIso ?? (() => new Date(0).toISOString()))(),
        callerPrincipal: LOCAL_CALLER_PRINCIPAL,
      },
    });
    return appended.ok ? { ok: true, questionId } : { ok: false, code: appended.error.code };
  },
});

const controlHandlers = (
  composition: DaemonComposition,
  clock: DaemonClockPort,
  holder: { current?: ReturnType<typeof createDaemonRuntime> },
  watchState: WatchState,
) => ({
  poke: () => {
    void holder.current?.tick();
    return { ok: true as const, data: { applied: true as const } };
  },
  status: () => {
    const read = readDaemonStatus({
      store: composition.store,
      nowMs: clock.nowMs(),
      socket: {
        path: composition.socketPath ?? composition.settings.socketPath,
        transport: composition.settings.transport,
        reachable: true,
      },
      supervisor: supervisorDescriptor({
        kind: composition.supervisorKind ?? "systemd-user",
        unit: composition.unit,
        scope: "",
        installed: false,
        linger: false,
      }),
      mergeCodePath:
        composition.mergeCodePath ?? (composition.landingPass === undefined ? "absent" : "present"),
      degraded: [],
    });
    if (!read.ok) return { ok: false as const, code: read.code };
    return {
      ok: true as const,
      data: {
        live: true as const,
        instance: read.data.instance,
        queueDepth: read.data.queueDepth,
        lanes: read.data.lanes,
      },
    };
  },
  lane: (payload: { readonly ref: string }) => {
    const lanes = readDaemonLanes(composition.store);
    if (!lanes.ok) return { ok: false as const, code: "daemon.state-recovery-failed" };
    const latest = new Map<string, DaemonLaneRecord>();
    for (const lane of lanes.records) latest.set(lane.ref, lane);
    const lane = latest.get(payload.ref);
    return lane === undefined
      ? { ok: false as const, code: "queue.entry.unobserved" }
      : { ok: true as const, data: { live: true as const, lane } };
  },
  subscribe: (payload: { readonly topic: ControlTopic }) => {
    // An unknown topic is refused from the declaration before any store read:
    // the delivered handler accepted it and served the `lanes` snapshot under
    // the requested name (DEC-L, AC-F8-1).
    if (!(CONTROL_TOPICS as readonly string[]).includes(payload.topic)) {
      return { ok: false as const, code: "events.topic-unknown" };
    }
    const snapshot = watchState.snapshot(payload.topic);
    if (snapshot === undefined) {
      // An event topic: accepted, with no synthetic baseline and no read.
      return { ok: true as const, data: { topic: payload.topic } };
    }
    watchState.prime(payload.topic);
    return { ok: true as const, data: { topic: payload.topic, snapshot, cursor: 0 } };
  },
  drain: (payload: { readonly lockToken: string }) => {
    const active = holder.current?.state();
    if (active === undefined) return { ok: false as const, code: "daemon.socket-unreachable" };
    const lock = composition.lock.read();
    if (lock.state === "held" && lock.record.lockToken !== payload.lockToken) {
      return { ok: false as const, code: "fallback.invocation" };
    }
    void holder.current?.stop("drain");
    return { ok: true as const, data: { draining: true as const, lanes: [] } };
  },
  stop: (payload: { readonly lockToken: string }) => {
    const active = holder.current?.state();
    if (active === undefined) return { ok: false as const, code: "daemon.socket-unreachable" };
    const lock = composition.lock.read();
    if (lock.state === "held" && lock.record.lockToken !== payload.lockToken) {
      return { ok: false as const, code: "fallback.invocation" };
    }
    void holder.current?.stop("immediate");
    return { ok: true as const, data: { stopping: true as const } };
  },
  /**
   * `takeover` stays a constant refusal with its delivered identity. The control
   * error frame echoes `type: "status"` for a `takeover` request because the
   * delivered GH-238 transport frame carries that constant; it predates this
   * change, no assertion here pins it, and it is explicitly OUT OF SCOPE for
   * GH-286 (NF-8). A future protocol pass owns the echo and the frame shape.
   */
  takeover: () => ({ ok: false as const, code: "daemon.takeover-refused" }),
});
