/**
 * `@delivery-os/core` application tier — use-case orchestration.
 * No I/O; ports injected; types only at scaffold.
 */

/** Placeholder marker for the application tier. */
export type AppPlaceholder = { readonly __tier: "app" };

export {
  evaluateMergeLanding,
  type LandingActionOutcome,
  type LandingAppendResult,
  type LandingConfigRead,
  type LandingDecisionRecordsRead,
  type LandingEvaluationPorts,
  type LandingHeadRead,
  landingDecisionMatches,
  landingShadowRecord,
  type MergeLandingEvaluationInput,
  type MergeLandingEvaluationOutcome,
  type MergeLandingEvaluationResult,
} from "./merge-landing-decision.js";
export {
  deriveCiFailureEvidence,
  evaluateHeldLanding,
  failingChecksOfPage,
  isGreenCheckRunPage,
  type HeldLandingAppendResult,
  type HeldLandingCheckRunPage,
  type HeldLandingCheckRunsRead,
  type HeldLandingEvaluationInput,
  type HeldLandingEvaluationOutcome,
  type HeldLandingEvaluationPorts,
  type HeldLandingEvaluationResult,
  type HeldLandingEvidenceDerivation,
  type HeldLandingOpenRequest,
  type HeldLandingOpenRequestsRead,
  type HeldLandingRecordsRead,
  type HeldLandingWorkflowEvidenceRead,
} from "./merge-held-landing.js";

export {
  type ControlHandlerResult,
  type ControlServer,
  type ControlServerHandlers,
  type ControlServerOptions,
  type ControlSubscribeAccept,
  createControlServer,
} from "./control-server.js";

/**
 * The daemon execution ledgers (GH-238 F-2, F-7): instance, heartbeat, lane,
 * reconciliation, and preemption records over the injected state port.
 */
export {
  appendDaemonHeartbeat,
  appendDaemonInstance,
  appendDaemonLane,
  appendDaemonPreemption,
  appendDaemonReconciliation,
  type DaemonAppendResult,
  type DaemonLedgerRead,
  readDaemonHeartbeat,
  readDaemonInstance,
  readDaemonLanes,
  readDaemonPreemptions,
  readDaemonReconciliations,
} from "./daemon.js";
export {
  type DaemonDispatchResultInput,
  type DaemonDispatchResultOutcome,
  daemonAttemptId,
  recordDaemonDispatchResult,
} from "./daemon-dispatch-result.js";
export {
  type ApplyPreemptionInput,
  type ApplyPreemptionResult,
  applyPreemption,
  type PreemptionBoundaryObservation,
  type PreemptionReleasePort,
  type ReevaluatePendingInput,
  reevaluatePendingPreemptions,
} from "./daemon-preemption.js";
export {
  type DaemonEvidenceProvider,
  type DaemonReconcileInput,
  type DaemonReconcileResult,
  reconcileDaemon,
} from "./daemon-reconcile.js";
export {
  createDaemonRuntime,
  type DaemonRuntime,
  type DaemonRuntimeFailure,
  type DaemonRuntimePorts,
  type DaemonRuntimeState,
  readRuntimeHeartbeat,
  readRuntimeInstance,
} from "./daemon-runtime.js";
export {
  type DaemonStatusInput,
  type DaemonStatusRead,
  readDaemonStatus,
} from "./daemon-status.js";
export {
  recordResumeIntent,
  runSupervisionCycle,
  SUPERVISE_ONLY_DEGRADATION,
  type SupervisionAction,
  type SupervisionHandle,
  type SupervisionInput,
  type SupervisionPorts,
  type SupervisionResult,
} from "./daemon-supervision.js";
export {
  installSupervisor,
  type SupervisorResult,
  uninstallSupervisor,
} from "./daemon-supervisor.js";
// GH-489: the pure state-service supervisor unit renderer (KillMode=process, no
// PartOf). It imports no state module.
export {
  renderStateServiceUnit,
  type StateServiceUnitInput,
  stateServiceUnitName,
} from "./state-service-supervisor.js";
export {
  boundLastMessage,
  type DispatchAdmission,
  type DispatchLeaseClaim,
  type DispatchPeakWatchPorts,
  type DispatchPorts,
  type DispatchRunResult,
  type DispatchSeatBindingCoveragePort,
  type DispatchSeatBindingCoverageResult,
  type DispatchTruthReads,
  type DispatchWorktreeProvisioning,
  dispatchRenewalCadenceMs,
  lanePushEvidenceRefsForAttempt,
  runDispatch,
} from "./dispatch.js";
export {
  type DispatchAttemptsReadInput,
  type DispatchAttemptsReadPorts,
  type DispatchAttemptsReadResult,
  readDispatchAttemptHistory,
} from "./dispatch-attempts.js";
export {
  type DispatchGateRead,
  type DispatchHandoverResult,
  type DispatchSummaryResult,
  handoverDispatchEvidence,
  readDispatchGate,
  resolveDispatchDivergenceEvidence,
  revertDispatchHandoverEvidence,
  summarizeDispatchEvidence,
} from "./dispatch-gate.js";
export {
  DISPATCH_RESUMABLE_DAEMON_STATES,
  type DispatchLaneResolutionInput,
  resolveDispatchLane,
} from "./dispatch-lane.js";
/**
 * The lane's own evidence push (GH-416 F-1..F-4): resolve, act, append, answer
 * over injected ports; one fast-forward act, one durable record, nothing
 * authored.
 */
export {
  type DispatchLanePushAnswered,
  type DispatchLanePushPorts,
  type DispatchLanePushRefusal,
  type DispatchLanePushResult,
  type LanePushBranchFact,
  type LanePushIdentity,
  runDispatchLanePush,
} from "./dispatch-lane-push.js";
export {
  type LaneSyncMergeOutcome,
  type LaneSyncPorts,
  type LaneSyncResult,
  OPEN_SYNC_MAX_CANDIDATES,
  type OpenSyncCandidate,
  type OpenSyncCandidateList,
  type OpenSyncCommandData,
  type OpenSyncEntry,
  type OpenSyncEntrySync,
  type OpenSyncPorts,
  type OpenSyncPublicationFact,
  type OpenSyncPublishResult,
  type OpenSyncResult,
  type OpenSyncSummary,
  type OpenSyncVerificationFact,
  type OpenSyncVerifyResult,
  runOpenSync,
  runLaneSync,
} from "./dispatch-lane-sync.js";
export {
  newestDispatchLaneWorktreePaths,
  type OperatorDeliveringRead,
  type OperatorLaneReadFailure,
  type OperatorStatusRead,
  readOperatorDelivering,
  readOperatorStatus,
} from "./dispatch-lane-view.js";
export {
  type DispatchLastMessageRead,
  type DispatchTranscriptRead,
  type DispatchTranscriptResult,
  readDispatchLastMessage,
} from "./dispatch-last-message.js";
export {
  appendDispatchAttempt,
  appendDispatchDivergence,
  appendDispatchHandover,
  appendDispatchLane,
  appendDispatchLanePush,
  appendDispatchLaneSync,
  appendDispatchLaneWorktree,
  appendDispatchSeatBinding,
  type DispatchAppendResult,
  type DispatchLedgerRead,
  foldDispatchDivergences,
  isDispatchLaneRecord,
  isDispatchLaneSyncRecord,
  isDispatchLaneWorktreeRecord,
  isDispatchSeatBindingPayload,
  isEvidenceClass,
  latestDispatchLaneFor,
  latestDispatchLaneWorktreeFor,
  latestDispatchSeatBindingFor,
  readDispatchAttempts,
  readDispatchDivergences,
  readDispatchHandover,
  readDispatchLanePushes,
  readDispatchLaneSyncs,
  readDispatchLanes,
  readDispatchLaneWorktrees,
  readDispatchSeatBindings,
  resolveDispatchDivergence,
  writeDispatchAuthority,
} from "./dispatch-ledger.js";
export {
  createDispatchLogSink,
  type DispatchLogSinkInput,
  dispatchLogsDirectoryName,
  dispatchLogsFamilyRoot,
  dispatchLogsRefDirectory,
} from "./dispatch-log-sink.js";
export {
  type DispatchLogReadInput,
  readDispatchLog,
} from "./dispatch-log-tail.js";
export {
  type DispatchPeakObservation,
  type DispatchPeakResume,
  type DispatchPeakRulesLookup,
  type DispatchPeakZoneFactsFor,
  evaluateDispatchPeakResume,
  observeDispatchPeak,
  standingPeakPark,
} from "./dispatch-peak-pause.js";
export {
  compareSeatBinding,
  differingIdentityCount,
  foldCounts,
  foldSeatBinding,
  laneSeatFacts,
  type SeatBindingVerificationView,
  seatBindingEntryKey,
  seatBindingVerificationView,
} from "./dispatch-seat-binding.js";
export {
  type DispatchStopOutcome,
  type DispatchStopPorts,
  executeDispatchStop,
} from "./dispatch-stop.js";
export {
  appendCommandReceipt,
  appendOutboxEffect,
  type BeginCommitEffectInput,
  beginCommitEffect,
  type DaemonEffectDetectionInput,
  detectDaemonEffects,
  type EffectAppendResult,
  type EffectLedgerRead,
  type RecoverCommitEffectInput,
  type RecoverCommitEffectResult,
  readCommandReceipts,
  readOutboxEffects,
  recordRedriveRequest,
  recoverCommitEffect,
} from "./effects.js";
/**
 * The derived host-index fold (GH-288 F-2, DEC-4, DEC-14, DEC-18): the pure
 * upsert/prune/revision rule over one read, with the DEC-18 key guard.
 */
export {
  corruptHostIndexSiblingName,
  type HostIndexMaintenanceInput,
  type HostIndexMaintenanceResult,
  type HostIndexRootProbe,
  maintainHostIndex,
  parseHostIndexDocument,
  serializeHostIndexDocument,
} from "./host-index.js";
/* --------------------- loop supervision profile (GH-348) ----------------- */
export {
  type CorroboratorInput,
  corroborateDelivery,
  type DaemonLaneFact,
  type DispatchLaneFact,
  daemonEvidenceClass,
  dispatchEvidenceClass,
  evidenceClassContribution,
  foldDeliveryEvidence,
  type LaneLiveness,
  LOOP_EVIDENCE_CLASSES,
  type LoopEvidenceClass,
  newestLanePerRef,
} from "./loop-corroborator.js";
export {
  endedSessionRecord,
  freshSessionTitle,
  type LoopSessionEffect,
  type LoopSessionFacts,
  type LoopSessionPort,
  loopSpawnInput,
  loopSpawnPrompt,
  sessionRecordFrom,
} from "./loop-session.js";
export {
  absentSessionFacts,
  createLoopSupervisor,
  type LoopCoordinatorRead,
  type LoopDelay,
  type LoopDelayReason,
  type LoopExit,
  type LoopFailure,
  type LoopLedgerPort,
  type LoopLedgerRead,
  type LoopLedgerSnapshot,
  type LoopLogSink,
  type LoopProcessPort,
  type LoopProgressState,
  type LoopRecordAppend,
  type LoopResult,
  type LoopStartReceipt,
  type LoopStopData,
  type LoopSupervisor,
  type LoopSupervisorPorts,
  type LoopTerminateOutcome,
  loopBudgetEpoch,
  loopLeaseOf,
} from "./loop-supervisor.js";
export {
  createResidentPolling,
  type ResidentPolling,
  type ResidentPollingInput,
} from "./polling.js";
/**
 * The `projects list` projections (GH-288 F-3, F-4, F-5, DEC-6, DEC-7, DEC-8):
 * the handover matrix, the daemon reason selector, the exact five-field row, and
 * the key ordering.
 */
export {
  type AuthorityEvidence,
  classifyProjectStateLocation,
  type DaemonComposition,
  type DaemonMountCapability,
  type DaemonMountFact,
  type DaemonProbeFacts,
  type DaemonSocketFact,
  daemonReasonFor,
  type HandoverEvidence,
  orderProjectEntries,
  type ProjectGroupMemberResolution,
  projectGroupEntry,
  projectGroupMemberEntry,
  projectHandoverState,
  projectListEntry,
  projectMemberHealth,
  resolveProjectGroupMember,
  selectDaemonReachability,
  type WorkspaceLocatedMember,
} from "./projects.js";
/**
 * The queue/scheduling use-case orchestration (GH-237 F-1..F-12): the intent,
 * lease, park, and incident ledgers over the injected `StateStorePort`, composed
 * from the pure domain policy. The state tier stays contract-only; this tier may
 * import domain policy.
 */
export {
  addQueueDependency,
  claimDispatchLease,
  claimQueueLease,
  claimSingleFlightRefusal,
  reconcileQueueLeases,
  type DispatchAdmissionRefusal,
  type DispatchLeaseClaimOutcome,
  type DispatchLeaseRenewalOutcome,
  declareQueueEntry,
  dispatchAdmissionRefusal,
  leaseRecordHeartbeatAgeMs,
  normalizedQueueEdges,
  prioritizeQueueEntry,
  type QueueActiveLeaseRead,
  type QueueClaimOutcome,
  type QueueClaimResult,
  type QueueDeclaredScope,
  type QueueLiveDeclaredScope,
  type QueueDependencyRemovalOutcome,
  type QueueDependencyRemovalResult,
  type QueueGraphEdge,
  type QueueGraphFold,
  type QueueIntentFailure,
  type QueueIntentOutcome,
  type QueueIntentResult,
  type QueueLeaseFailure,
  type QueueLeaseReconcileOutcome,
  type QueueLeaseReconcileResult,
  type QueueLedgerRead,
  type QueueParkRead,
  type QueueParkRecoveryOutcome,
  type QueueParkRecoveryResult,
  type QueueReadReason,
  type QueueReconcileMutationResult,
  type QueueReconcileOutcome,
  type QueueReleaseOutcome,
  type QueueReleaseResult,
  type QueueRemovalMutationResult,
  type QueueRemovalOutcome,
  queueDependencyRecordKey,
  queueEntryRecordKey,
  queueGraphDocumentPath,
  queueIncidentRecordKey,
  queueLaneLeaseRecordKey,
  queueLeaseRecordKey,
  queueParkRecordKey,
  queueRemovalForCloseout,
  queueRemovalRecordKey,
  readActiveLeases,
  readQueueDependencies,
  readQueueEntries,
  readQueueFold,
  readQueueIncidents,
  readQueueLeases,
  readQueueParkPass,
  readQueueParks,
  readQueueRemovals,
  reconcileQueueEntries,
  recoverQueueParks,
  releaseLandedPeakParks,
  releaseQueueLease,
  removeQueueDependency,
  removeQueueEntry,
  renewDispatchLease,
} from "./queue.js";
/**
 * The one state-scope policy (GH-288 F-1, F-6, DEC-12): the host-root rule, the
 * derived project root, the declared `unbound` scope, and the closed identity
 * outcomes over injected facts and the marker seam.
 */
export {
  type CheckoutIdentityFacts,
  type CloneScopeInput,
  type CloneScopeOutcome,
  checkoutDirectoryName,
  cloneKeyFor,
  type HostStateRootInput,
  hostIndexPath,
  type LaneWorktreePlacement,
  type LegacyStoreFacts,
  legacyStoreWarning,
  type LocalStateScopes,
  type ProjectIdentityPorts,
  type ProjectsScopeFailure,
  parseProjectIdentityMarker,
  projectDiscriminator,
  projectStateRoot,
  projectsContainerPath,
  resolveCloneScope,
  resolveHostStateRoot,
  resolveLaneWorktreePlacement,
  resolveLocalStateScopes,
  scopeProjectKey,
  type StateScopeRoots,
  sanitizeProjectBasename,
  serializeProjectIdentityMarker,
  stateScopeEnvironmentName,
  stateScopeRoots,
  unboundStateRoot,
} from "./state-scope.js";
/**
 * The supervision battery fold (GH-295 F-1..F-7, DM-1..DM-4): one whole-store
 * read projected into artifact facts, classified, and assembled into the
 * `delivery.supervision.v1` report.
 */
export {
  createStateSupervisionReadPort,
  createStateSupervisionWritePort,
  runSupervisionBattery,
  type SupervisionActingFact,
  type SupervisionAppendResult,
  type SupervisionBatteryInput,
  type SupervisionBatteryResult,
  type SupervisionClaimFact,
  type SupervisionClaimRefusal,
  type SupervisionEconomicsWritePort,
  type SupervisionExhaustionAppend,
  type SupervisionLaneFact,
  type SupervisionLeaseFact,
  type SupervisionParkAppend,
  type SupervisionParkAppendResult,
  type SupervisionReadPort,
  type SupervisionReadRequest,
  type SupervisionReadResult,
  type SupervisionRestartAdmission,
  type SupervisionRestartAppend,
  type SupervisionRestartFact,
  type SupervisionScopeSnapshot,
  type SupervisionWritePort,
} from "./supervise.js";
export {
  type WatchInput,
  type WatchRead,
  watchLines,
} from "./watch.js";
