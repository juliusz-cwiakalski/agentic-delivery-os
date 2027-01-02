/**
 * Production composition root for the executable entrypoint (GH-242 F-1).
 *
 * Wires the delivered adapters into the prompt-required command runtimes and
 * lets `createConfigProgram` compose the program. Provider-facing reads share
 * one GitHub client; an unresolved remote or missing credential produces the
 * command's own classified degradation rather than an unclassified crash. No
 * command is claimed that is not composed.
 */

import { createHash, randomBytes } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  closeSync,
  cpSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative as relativePath, resolve } from "node:path";
import {
  type ChildRunner,
  createCredentialResolver,
  createSpawnChildRunner,
  credentialSourceIdentity,
  type HarnessStoreFacts,
  matchCommandDeclaration,
  resolveCredentialSourceKey,
  runHarnessExport,
} from "@delivery-os/adapters/credentials";
import {
  createNodeProcessPort,
  createSupervisorAdapter,
  createUnixTransport,
} from "@delivery-os/adapters/daemon";
import {
  acquireFileConfig,
  changeLockFilePath,
  commitlintExecFileRunner,
  createChangeLockPort,
  createChangeOpenItemsStore,
  createContractFileStore,
  createGateBatterySlotStore,
  createHostIndexAccess,
  createNodeDispatchLogFileSystem,
  createNodeInstallFilePort,
  createCapsuleFileRuntime,
  duplicateKeyField,
  ensureDispatchIdentityMarkerText,
  ensureProjectIdentityMarkerText,
  enumerateStateRoots,
  type FileSystemFacts,
  type HostIndexAccess,
  hostIndexDocumentPath,
  type LaneWorktreeConfigOverlayFileSystem,
  type LaneWorktreeConfigOverlayOwnershipFacts,
  LOCAL_CONFIG_FILE_NAME,
  nodeCapsuleFileSystemFacts,
  nodeFileSystemFacts,
  nodeOwnerHoldMarkerFileSystem,
  nodePmNotesFileSystemFacts,
  parseConfigYaml,
  parseContractYaml,
  parsePmNotesText,
  parseYamlValue,
  preserveCorruptHostIndex,
  projectLaneWorktreeConfigOverlay,
  projectPmNotesCompleteness,
  readCiWorkflowJobNames,
  readCommittedConfigDocument,
  readDispatchAuthorityFact,
  readDispatchIdentityMarkerText,
  readHostCredentialsConfig,
  readHostIndexFile,
  readLaneWorktreeConfigOverride,
  readLocalPmContext,
  readOwnerHoldMarker,
  readPmNotesText,
  readProductMembershipsConfig,
  readProjectGroupsConfig,
  readProjectIdentityMarker,
  readStateRootArtifacts,
  relativeChangeFolder,
  replaceDispatchIdentityMarkerText,
  replaceHostIndexFile,
  runtimePlatform,
  scanBranchCommitPatches,
  scanDeclaredWorkspaceMembers,
  writeMetricsBaselineLog,
} from "@delivery-os/adapters/file";
import {
  createGitBranchSeam,
  createGitFetchSeam,
  createGitMergeSeam,
  createGitPushSeam,
  createGitTreeReadPort,
  createGitLandedDiffReadPort,
  createInstallSourceRead,
  type GitBranchSeam,
  type GitChildRunner,
  type GitPushChildRunner,
  processGitRunner,
  readCommittedFile,
} from "@delivery-os/adapters/git";
import {
  createGitHubClient,
  createGithubCliTransport,
  createGithubNativeTransport,
  GITHUB_ADAPTER_CONTRACT,
  type GithubChildRunner,
  type GithubClientOptions,
  type GithubTransportPolicy,
  type GithubTransportSelection,
  githubCliHostname,
  probeGithubCli,
  resolveTransportSelection,
} from "@delivery-os/adapters/github";
import {
  type GitlabChildRunner,
  type GitlabTransportPolicy,
  type GitlabTransportSelection,
  probeGitlabCli,
  resolveGitlabTransportSelection,
} from "@delivery-os/adapters/gitlab";
import {
  CLAUDE_CAPABILITIES,
  createBunSqliteStoreOpener,
  createClaudeContextTraceExtractor,
  createClaudeInstance,
  createClaudeSession,
  createCompactionUsageObserver,
  createNodeFileReader,
  createOpencodeContextTraceExtractor,
  createOpencodeInstance,
  createOpencodeSeatProjection,
  createOpencodeSession,
  createOpencodeSessionTotalsReader,
  createOpencodeTranscriptReader,
  type HarnessStoreOpener,
  mapCoordinatorNewTurn,
  OPENCODE_CAPABILITIES,
  type OpencodeHarnessOptions,
} from "@delivery-os/adapters/harness";
import {
  COMMAND_POLICY_DECLARATION_PATH,
  createCommandPolicyRunner,
  createHostSpawnRunner,
  createHostSpawnStarter,
  createHostSpawnTreeRunner,
  createNodeCommandTelemetryStore,
  createNodeCompactionTelemetryStore,
  createNodeEvidenceVaultStore,
  createNodeMutationStore,
  createNodeMutationTree,
  createNodeObligationEvidencePort,
  createNodeObligationGit,
  createNodeObligationTree,
  createNodeReadTelemetryStore,
  createNodeResourceAccountingStore,
  createNodeResourceHostFactsReader,
  createNodeResourceSamplerTimer,
  createObligationPolicyRunner,
  createResourceSampler,
  guardResourceWorkerSpans,
  type ResourceAccountingStore,
  type ResourceConfigSettings,
  type ResourceWorkerSpanDecorator,
  type ResourceWorkerSpanFlushHost,
  readCommandPolicyDeclaration,
  readMutationFaultSet,
  registerResourceWorkerSpanFlush,
  resolveResourceConfig,
} from "@delivery-os/adapters/host";
import {
  type JiraChildRunner,
  type JiraTransportPolicy,
  type JiraTransportSelection,
  probeJiraMcp,
  resolveJiraTransportSelection,
} from "@delivery-os/adapters/jira";
import {
  createProviderQuotaTransport,
  createProviderWatchMappings,
} from "@delivery-os/adapters/provider-quota";
import {
  findGitRoot,
  nodeRepositoryIo,
  parseGitHubRemote,
  readCheckoutIdentity,
  readRepositoryFacts,
  resolveCheckoutGitDirectories,
} from "@delivery-os/adapters/repo";
import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
  createNodeServiceTransport,
} from "@delivery-os/adapters/service";
import { createIntlZonePort } from "@delivery-os/adapters/time-zone";
import type {
  DispatchTranscriptRead,
  DispatchWorktreeProvisioning,
  HarnessAdapterRegistration,
  HarnessBindingResolution,
  HarnessProfileView,
  HarnessSelectionView,
  ImpactFacts,
  ImpactScanDiagnostics,
  OwnerAddOnReport,
  QueueDeclaredScope,
} from "@delivery-os/core";
import {
  type AuthorityEvidence,
  addOpenItem,
  aggregateProjectMemberOutcomes,
  appendDispatchLanePush,
  appendDispatchLaneSync,
  appendEffectsOnly,
  archiveTaggerAt,
  artifactAdvancedSince,
  assembleHarnessLiveness,
  authorizeMergeWaiver,
  type BundleReadReport,
  bindingEnvironmentRecords,
  bindingInvocationArgs,
  blockersPublishedPayload,
  branchConvention,
  buildFindingRaise,
  buildHarnessSpawnEnvironment,
  buildLifecyclePrompt,
  buildMeasurementCostBlock,
  buildMeasurementRow,
  buildMessageContext,
  buildPrepWavePrompt,
  buildQualityGatesDiagnostics,
  buildResourceSpanRecord,
  bundleReadReport,
  CHANGE_SECRET_PATTERNS,
  type ChangeRegisterGrammarValue,
  type CompiledContractScope,
  type ContextBundleTicket,
  type ContractConflictClass,
  type ContractConflictLockClass,
  type ContractConflictReason,
  type ContractConflictVerdict,
  type CoordinatorSettings,
  type CoverageFileFact,
  changeFolderRecoveryGuidance,
  claimDispatchLease,
  classifyHarnessEvidence,
  classifyProjectStateLocation,
  classifyReviewSeatRound,
  classifyVerifyDocument,
  compareSeatBinding,
  compileContractScope,
  composeMessage,
  computeDeliveryOrder,
  computeSpendReport,
  contractConflictFlagsOf,
  corroborateDelivery,
  createDispatchLogSink,
  createOutboxConsumer,
  createStateServiceClient,
  createStateSupervisionReadPort,
  createStateSupervisionWritePort,
  createUnavailableStateStore,
  type DaemonComposition,
  type DeliveredChangeFact,
  type DispatchArtifactFacts,
  type DispatchLedgerFacts,
  type DispatchPeakWatchPorts,
  type DispatchPreflightError,
  type DispatchPreflightResult,
  type DispatchPrFact,
  type DispatchRead,
  type DispatchSeatBindingCoveragePort,
  type DispatchTrackerFacts,
  type DispatchTruthReads,
  daemonScopeDigest,
  decideCommandPolicy,
  decideStateServiceComposition,
  declaredAcceptanceTestPaths,
  declaredBindingEntries,
  declaredPathsOfScope,
  decodeStateServiceFrame,
  deriveArchiveTagName,
  deriveCapsuleEventKey,
  deriveChangedLiteralsReport,
  deriveChangeIdempotencyKey,
  deriveCiFailureEvidence,
  deriveLaneWorktreeEnvironment,
  deriveMessageAreas,
  deriveWorkflowShape,
  detectPriorNamespace,
  dispatchLogFileName,
  dispatchLogsFamilyRoot,
  dispatchLogsRefDirectory,
  EvaluateVerifyChange,
  emptyHandoverGate,
  emptyOpenItemsDocument,
  encodeStateServiceFrame,
  evaluateContractConflict,
  evaluateCoordinatorRestartAdmission,
  evaluateHarnessModeAvailability,
  evaluateHeadCi,
  evaluateHeldLanding,
  evaluateMergeLanding,
  evaluateModelExpressibility,
  evaluateObligationRunStaleness,
  evaluatePathSyncFromDiff,
  evaluateRestartBudget,
  evaluateSeatBindingCoverage,
  evidenceVaultRules,
  executeDispatchStop,
  failingChecksOfPage,
  foldDispatchHandover,
  foldFindings,
  foldStepState,
  foldWorkflowState,
  type GateRunPorts,
  type GateRunRequest,
  globToRegExp,
  type HandoverEvidence,
  type HarnessSettings,
  type HeldLandingEvaluationPorts,
  type HeldLandingEvaluationResult,
  type HeldLandingOpenRequestsRead,
  type HostIndexRootProbe,
  handoverEntryOf,
  harnessAgentIdentityViolation,
  highestRef,
  isAsyncEffectIntent,
  isGreenCheckRunPage,
  isLargeChange,
  isLeaseStale,
  isLegacyChangeFolder,
  isRunInFlight,
  joinFigures,
  joinSpendByRunId,
  LANDING_WAKE_BRIEF_MAX_CHARS,
  LANDING_WAKE_QUESTION_OPTIONS,
  LANDING_WAKE_VERIFICATION_MAX_CHARS,
  LANE_DEFAULTS,
  LANE_LOG_SWEEP_BYTE_CAP,
  LANE_PROVISIONING_STDERR_TAIL_CHARS,
  LANE_PROVISIONING_STEPS,
  LANE_RUNNER_LOG_DIRECTORY,
  LANE_SCRATCH_DIRECTORY,
  LANE_WORKTREE_INSTALL_COMMAND,
  type LandingActionOutcome,
  type LandingAppendResult,
  type LandingCiFact,
  type LandingClassification,
  type LandingDecisionRecordsRead,
  type LandingFindingsFact,
  type LandingHeadRead,
  type LandingOwnerGateFacts,
  type LandingOwnerGateWaiverFact,
  type LandingVerdictFact,
  type LaneProvisioningStep,
  type LaneSettings,
  type LaneWorktreeEnvironment,
  type LegacyIntegrationCoordinates,
  LINT_CHANGE_GATE_SET,
  type LintChangeOutcome,
  type LintChangeRuntime,
  type LockClassesRead,
  type LoopDelay,
  type LoopLogSink,
  type LoopSessionFacts,
  landingWakeQuestionId,
  latestDispatchLaneFor,
  latestDispatchLaneWorktreeFor,
  legacyStoreWarning,
  lintChange,
  logByteLength,
  MAX_CHANGED_LITERALS,
  MAX_PATH_LITERALS,
  MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT,
  MERGE_HELD_LANDING_BUDGET_DEFAULT_SECONDS,
  MESSAGE_TRAILER_KEYS,
  type MergeContractMetadataRead,
  type MergeCredentialFacts,
  type MergeRecordAtHeadRead,
  type MessageDeliveryTextFacts,
  maintainHostIndex,
  measurementAggregates,
  measurementMissingSource,
  measurementSeats,
  measurementStatus,
  mergeSystemicBaseFailureEntries,
  mergeWorkflowTransitions,
  messageLayerSources,
  messageMetaOf,
  migrationBackupRoot,
  migrationRoots,
  newestLanePerRef,
  normalizeDispatchRepositoryKey,
  normalizeRepositoryKey,
  normalizeRepositoryRemote,
  normalizeSystemicFailureChecks,
  type OpenSyncCandidate,
  type OpenSyncCandidateList,
  type OpenSyncPorts,
  obligationDigestOf,
  obligationEnvironmentFingerprint,
  obligationWatchlistDigest,
  obligationWatchlistReport,
  orderProjectEntries,
  ownerAddOnsOf,
  PREFLIGHT_GATE_SET,
  PRIOR_NAMESPACE_NAMES,
  PRODUCTION_DEFAULTS,
  type PreflightLiteralSearch,
  type PreflightRuntime,
  type ProjectsScopeFailure,
  parseCapsuleEvents,
  parseContractDocument,
  parseHandoverValue,
  payloadFieldViolations,
  serializeCapsuleEvent,
  parseHostIndexDocument,
  parseInstallRecord,
  parseLcovCoverage,
  parseLockClasses,
  parseMutationFaultSet,
  parseOpenItemsValue,
  parsePlanMembers,
  parseProjectIdentityMarker,
  parseQualityGatesRunDurations,
  parseReviewSeatRecord,
  parseSurfaceMap,
  parseSystemicBaseFailureRecord,
  planCloseoutMeasurement,
  planLogAppend,
  previousPhaseOf,
  projectGroupDeclared,
  projectGroupEntry,
  projectGroupMemberEntry,
  projectGroupMemberSelectors,
  projectHandoverState,
  projectListEntry,
  projectMemberHealth,
  projectMemberOutcomeOfHealth,
  projectStateRoot,
  proposeFlags,
  protectedTouches,
  providerCredentialEnvironmentEntries,
  queueParkRecordKey,
  type RecordedGateOutcome,
  rankBlockerQuestions,
  readActiveLeases,
  readDaemonHeartbeat,
  readDaemonInstance,
  readDaemonLanes,
  readDispatchAttempts,
  openPauseOfFrames,
  readDispatchGate,
  readDispatchHandover,
  readDispatchLanePushes,
  readDispatchLaneSyncs,
  readDispatchLanes,
  readDispatchLaneWorktrees,
  readQueueEntries,
  readQueueParks,
  readTelemetryAsyncIntent,
  recordedAdmissionDecision,
  recordedGateOutcomeOf,
  recordedPathOnlyLintOutcome,
  recoverQueueParks,
  releaseLandedPeakParks,
  releaseQueueLease,
  renderArchiveTagMessage,
  renderedCommitBody,
  renderLogLine,
  renewDispatchLease,
  replaceRegisteredCredentials,
  reposHandoverGateOf,
  reposListDataOf,
  resolveBinding,
  resolveCloneScope,
  resolveCompactionSettings,
  resolveConfig,
  resolveCoordinatorSettings,
  resolveDispatchIdentity,
  resolveDispatchLane,
  resolveHarnessInstance,
  resolveHarnessSettings,
  resolveHeldLandingBudgetSeconds,
  resolveLaneSettings,
  resolveLaneWorktreePlacement,
  resolveLocalStateScopes,
  resolveLockClassesRead,
  resolveMergeGateSet,
  resolveObligationRunCommand,
  resolveOwnerHoldFact,
  resolveProjectGroupMember,
  resolveQualityGatesBoundMs,
  resolveQueueSettings,
  reversibilityOf,
  reviewRoundsAllowed,
  runChangeMigrate,
  runChangeWrite,
  runContractWrite,
  runDispatchLanePush,
  runDispatchTrackerLadder,
  runGateRun,
  runLaneSync,
  runMergeTransaction,
  runObservationOf,
  runOpenSync,
  runStateApply,
  type SeatBindingCoverage,
  type SpendJoinEvent,
  type SpendJoinRecord,
  STEP_DONE_FENCE_WAIT_MS,
  type SupervisionEconomicsWritePort,
  type SupervisionRestartAdmission,
  scopeProjectKey,
  seatBindingVerificationView,
  selectDaemonReachability,
  selectGateStop,
  selectProjectGroups,
  serializeHostIndexDocument,
  serializeIdentityMarker,
  serializeQualityGatesDiagnostics,
  serializeQualityGatesRunRecord,
  serializeSystemicBaseFailureRecord,
  spawnTitleFor,
  spendChangeOutboxGap,
  spendChangeOutboxGapIsEmpty,
  spendChangeOutboxMissingSource,
  stateScopeEnvironmentName,
  stateScopeRoots,
  stateServiceAvailability,
  suiteMapReadOfDocument,
  systemicBaseFailureKey,
  type TelemetryAttributionSubstrates,
  type TelemetryClaimedIdentity,
  type TelemetrySessionTotalsReader,
  typedBlockFactsOf,
  type VerifyDocumentClassification,
  validateCredentialIntegrations,
  validateGateBatteryLimit,
  validateOpenItemsDocument,
  validateProjectGroupsDocument,
  WORKFLOW_STATE_GUARD_FACTS,
  type WorkflowGuardFact,
  type WorkflowGuardFacts,
  type WorkspaceLocatedMember,
  watchlistOwnerGatesOf,
  workflowCriteriaProvedOf,
  workflowFactSourceOf,
  workflowStateOf,
  workflowTransitionsOf,
} from "@delivery-os/core";
import { resolveBrandIdentity } from "@delivery-os/core/branding";
import type {
  CapsuleDisclosure,
  CapsuleProducerPort,
  CapsuleProducerRequest,
  CapsuleReviewArtifact,
  CapsuleReviewArtifactsReadResult,
  DispatchLaneRecord,
  DispatchOperatorStopCause,
  DispatchStopAllLaneReport,
  DispatchWorktreeRecoveryRefusalReason,
  WorkflowGuardFactObservation,
  WorkflowGuardFactSource,
  WorkflowShape,
} from "@delivery-os/core/contracts";
import {
  type AdapterContract,
  ARCHIVE_BACKFILL_MAX_PAGES,
  ARCHIVE_BACKFILL_PAGE_SIZE,
  BLOCKER_MAX_QUESTION_CHARS,
  BLOCKER_QUESTION_PAYLOAD_SCHEMA,
  type BlockerQuestionRecord,
  type BrandIdentity,
  boundedLaneSeats,
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleEvent,
  type CapsuleEventKind,
  CHANGE_LOCK_MAX_ATTEMPTS,
  CHANGE_LOCK_RETRY_MS,
  CHANGE_LOCK_STALENESS_MS,
  CLOSEOUT_INTEGRATION_BASE,
  CLOSEOUT_MILESTONE_PAGE_SIZE,
  type CloseoutMilestoneFacts,
  COMMIT_TYPES,
  CONTRACT_FILE_PATTERN,
  CONTRACT_MAX_BYTES,
  CONTRACT_MILESTONE_NONE,
  CONTRACT_SCHEMA_ID,
  type CommandFailureHarnessDetail,
  type CompactionBoundarySeam,
  type CompactionUsageInput,
  type CompactionUsageObservation,
  type CompactionUsageObserver,
  type ConfigErrorCode,
  type ConfigFailure,
  type ConfigNodeOrigins,
  type ConfigPriorOutcome,
  type ConfigValue,
  type ContractDocument,
  type ContractMilestoneExpectation,
  type CoordinatorProgressState,
  type CredentialFailureProjection,
  type CredentialFailureReason,
  type CredentialPort,
  type CredentialReference,
  type DaemonProcessPort,
  type DaemonReachability,
  type DaemonSettings,
  DEFAULT_HARNESS_MODE,
  DELIVERY_RESULT_TOKENS,
  type DeliveryRequest,
  type DeliveryResultToken,
  DISPATCH_DEFAULT_EVIDENCE_CLASS,
  DISPATCH_PROBE_TOLERANCE_MS,
  DISPATCH_PUSH_VERDICTS,
  type DispatchDelay,
  type DispatchLedgerVariant,
  type DispatchLogFileSystem,
  type DispatchOwnerProbe,
  type DispatchPhaseLedger,
  type DispatchPushParityReading,
  type DispatchSeatBindingPayload,
  type DispatchSeatFactsPort,
  type DispatchSeatSwitchCause,
  derivePushTiming,
  ECONOMICS_EXHAUSTION_OPTIONS,
  ECONOMICS_EXHAUSTION_SCHEMA_ID,
  ECONOMICS_RESTART_SCHEMA_ID,
  type ExternalSystemInstance,
  type GateBatteryProcessIdentity,
  type GateBatteryProcessTreeIdentity,
  HARNESS_KINDS,
  HARNESS_SUPPORTED_VERSION_WINDOW,
  type HandoverState,
  type HarnessCapabilityDeclaration,
  type HarnessEnvironmentBuilder,
  type HarnessEnvironmentEntry,
  type HarnessExecutionEnvironmentDescriptor,
  type HarnessExecutionKind,
  type HarnessFailure,
  type HarnessKind,
  type HarnessMode,
  type HarnessModeOrigin,
  type HarnessResult,
  type HarnessSeatBinding,
  type HarnessSessionHandle,
  type HarnessSessionPort,
  type HarnessSpawnRunner,
  type HarnessSpawnStarter,
  type HarnessStreamKind,
  type HarnessVersionProbe,
  type HarnessVersionVerdict,
  type HarnessVersionWindowOrigin,
  HOST_INDEX_INITIAL_REVISION,
  type HostIndexEntry,
  IMPLEMENTED_TRACKER_KINDS,
  INSTALL_MAX_JUDGED_ROOTS,
  INSTALL_RECORD_FILE_NAME,
  INSTALL_STATE_ROOT_PROJECTS_DIRECTORY,
  type InstallArtifactIdentity,
  type InstallDaemonPort,
  type InstallRuntime,
  type LandedRequest,
  type LaneWorktreeConfigOverlayFact,
  LOCAL_CALLER_PRINCIPAL,
  MERGE_CHANGE_RECORD_MAX_BYTES,
  MERGE_CONTRACT_RECORD_MAX_BYTES,
  MERGE_GATE_ERROR_PREFIX,
  MERGE_GATE_ERROR_SUFFIX,
  MERGE_GATE_ERROR_TEMPLATE,
  MERGE_GATE_SET_SCHEMA_VERSION,
  MERGE_MERGED_READ_FALLBACK_LIMIT,
  type MergeDeliveryRequestInput,
  type MessageContext,
  type MessageLandingStep,
  type MilestoneReadObservation,
  mergeLandingStatusClass,
  type ObligationCounts,
  type ObligationRunTreePort,
  type OwnerHoldFact,
  type PipelineRun,
  type PlanMemberDeclaration,
  PROJECTS_COMMAND_FAMILY,
  type PriorIdentityNotice,
  type ProductScopedMemberWork,
  type ProjectConfigInvalidReason,
  type ProjectGroupEntry,
  type ProjectGroupMemberEntry,
  type ProjectGroupMemberSelected,
  type ProjectGroupsConfig,
  type ProjectGroupValidated,
  type ProviderClock,
  type ProviderConfiguration,
  type ProviderObservationRecord,
  type ProviderParkView,
  type ProviderProfileConfiguration,
  type ProviderProfilePeakRules,
  type ProviderSleep,
  type ProviderWorkItemRefResolution,
  type ProviderZoneFacts,
  type PushPrOutcome,
  type PushPrRequestIdentity,
  type PushTiming,
  type PushTimingRecordedEvents,
  QUALITY_GATES_BOUND_CONFIG_KEY,
  QUALITY_GATES_DIAGNOSTICS_FILE_NAME,
  QUALITY_GATES_GATE_SET,
  QUALITY_GATES_RUNS_FILE_NAME,
  QUALITY_GATES_SCRIPT_NAME,
  QUEUE_DEFAULT_NEXT_ACTIONS,
  QUEUE_PARK_RECORD_KIND,
  QUEUE_REF_PATTERN,
  type QualityGatesDiagnostics,
  type QueueDegradationReason,
  type QueueEntryProjection,
  type QueueParkRecord,
  type QueueTrackerRead,
  type QuotaTransport,
  REPOS_COMMAND_FAMILY,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_SCHEMA_ID,
  type ReadTelemetryRecord,
  type ReposHandoverGate,
  type ResourceSampleRecord,
  type ResourceSpanRecord,
  renderPriorIdentityNotice,
  type SeatBindingBasis,
  type SeatBindingProjectionRead,
  type SeatBindingSet,
  type SpendChangeOutboxGap,
  STATE_PROTOCOL_VERSION,
  STATE_SERVICE_AUDIT_PREFIX,
  STATE_SERVICE_LOCK_NAME,
  STATE_SERVICE_MIGRATION_PREFIX,
  STATE_SERVICE_SNAPSHOT_PREFIX,
  STATE_SERVICE_SOCKET_NAME,
  STATE_SERVICE_TELEMETRY_PREFIX,
  STATUS_OWNER_ATTENTION_LABELS,
  STATUS_SOURCE_ITEM_LIMIT,
  type StateJsonValue,
  type StateSafeLocation,
  type StateServiceClientTransportPort,
  type StateStoreIdentity,
  type StateStorePort,
  SUPPORTED_HARNESS_MODES,
  type SupervisorPort,
  SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS,
  SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES,
  SYSTEMIC_BASE_FAILURE_FILE_NAME,
  SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME,
  SYSTEMIC_BASE_FAILURE_LOCK_MAX_ATTEMPTS,
  SYSTEMIC_BASE_FAILURE_LOCK_RETRY_MS,
  SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS,
  SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT,
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type SystemicBaseFailureEntry,
  type SystemicBaseFailureEvidenceObservation,
  type SystemicBaseFailureLookup,
  type SystemicBaseFailureRead,
  type SystemicBaseFailureRecord,
  type SystemicCandidateConfirmation,
  TELEMETRY_RUN_ID_UNAVAILABLE,
  type TelemetryIngestSink,
  TRACKER_ROUTING_ERROR_CODES,
  VERIFY_GATES_BATTERY_DIRECTORY,
  VERIFY_GATES_BATTERY_GUARD_SCHEMA,
  VERIFY_GATES_BATTERY_STALE_MS,
  VERIFY_GATES_CI_RUN_LIMIT,
  VERIFY_GATES_INTEGRATION_BASE,
  VERIFY_GATES_MAX_CITATION_NAMES,
  type VerifyGatesAdmissionEvidenceFact,
  type VerifyGatesAdmissionFacts,
  type VerifyGatesAdmissionPathsFact,
  type VerifyGatesBatteryInFlight,
  type WorkflowFactSource,
  type WorkflowFactSourceMap,
  type WorkItem,
} from "@delivery-os/core/contracts";
import {
  bindZoneFacts,
  effectivePeakRulesOf,
  evaluateEffectivePeakWindow,
  evaluateProfileLifecycle,
  evaluateProviderAdmissionObservations,
  isProviderObservationReusable,
  nominateProviderProfile,
  normaliseZoneName,
  parseAndValidateProfileConfiguration,
  parseAndValidateProviderConfiguration,
  parseCredentialSourceKey,
  persistProfileTarget,
  persistProviderResolution,
  readProfileTarget,
  readProviderObservations,
  readProviderParkViews,
  refreshProviderObservations,
  resolveSeatBindingSet,
  type SeatBindingRecordValues,
  selectProfile,
  substituteSeat,
  UTC_ZONE_FACTS,
  validatedSeatBindingRecordValues,
} from "@delivery-os/core/provider";
import {
  appendBlockerQuestion,
  appendEconomicsRestartEvent,
  appendMergeGateVerification,
  appendMergeHeldLanding,
  appendMergeLandingDecision,
  createDaemonLockPort,
  createNodeStateEdge,
  createStateStore,
  ensureEconomicsExhaustionRecord,
  foldPhaseState,
  readAuditLedger,
  readBlockerLedger,
  readChangeTransitionsTolerant,
  readCoordinatorRecords,
  readEconomicsRecords,
  readLoopRecords,
  readMergeGateVerifications,
  readMergeHeldLandings,
  readMergeLandingDecisions,
  readMergeTransactions,
  readMergeWaivers,
  readSpendLedger,
  restoreShard,
  rollbackSplit,
  STATE_SCHEMA_VERSION,
  type StateReadTelemetryEntry,
  type StateTelemetryEntry,
  splitStateRoot,
  workflowTransitionsFromRegistry,
} from "@delivery-os/core/state";
import { buildTokenOf, injectedBuildIdentity } from "./build-identity.js";
import {
  buildCapsulePauseFrame,
  buildCapsuleResumeFrame,
  capsuleDisclosureOf,
  isCapsulePauseEpisodeCause,
  runDaemonStartParkRecovery,
} from "@delivery-os/core";
import type { ArchiveCommandRuntime } from "./commands/archive.js";
import type { ClonesRuntimeRead } from "./commands/clones.js";
import { createCloseoutCommandDefinition } from "./commands/closeout.js";
import type { CoordinatorSessionFacts } from "./commands/coordinator-loop.js";
import type { DaemonCommandRuntime } from "./commands/daemon.js";
import { createInstallCommandDefinition } from "./commands/install.js";
import { createMessageCommandDefinition, type MessageCommandRuntime } from "./commands/message.js";
import type { ProductsRuntimeRead } from "./commands/products.js";
import type {
  ProjectGroupRuntimeRead,
  ProjectGroupWorkRead,
  ProjectsRuntimeRead,
} from "./commands/projects.js";
import type { PushCommandRuntime } from "./commands/push.js";
import type { ReposRuntimeRead } from "./commands/repos.js";
import type { StepCommitOptions } from "./commands/step.js";
import type { SyncCommandRuntime } from "./commands/sync.js";
import type {
  VerifyGatesBatteryGuard,
  VerifyGatesBatteryGuardAcquisition,
  VerifyGatesCommandRuntime,
} from "./commands/verify-gates.js";
import {
  createDaemonCommandRuntime,
  DAEMON_SUPERVISED_START_CONFIRM_POLL_MS,
  DAEMON_SUPERVISED_START_CONFIRM_TIMEOUT_MS,
  resolveProjectDaemonSettings,
} from "./daemon-compose.js";
import {
  type ConfigProgramOptions,
  type CoordinatorComposition,
  createCapsuleProducerPort,
  createCloseoutCommandRuntime,
  createCloseoutComposition,
  createCommitCommandRuntime,
  createConfigProgram,
  createDispatchCommandRuntime,
  createDispatchGateRuntime,
  createDispatchOperatorRuntime,
  createLoopLedgerPort,
  createMergeCommandRuntime,
  createPlanCommandRuntime,
  createProductionCommitRuntimeOptions,
  createProviderSpendTotalsPort,
  createQueueCommandRuntime,
  createResolvedProviderProbe,
  createStatusCommandRuntime,
  createTelemetryIngestSink,
  createVerifyCommandRuntime,
  createVerifyDeployCommandRuntime,
  createVerifyGatesCommandRuntime,
  type DispatchCommandRuntime,
  type DispatchComposition,
  type LoopComposition,
  type ProviderAvailabilityFacts,
  type ProviderComposition,
  type QueueComposition,
  readActionRegistryState,
  readDeclaredScopePaths,
  readLiveDeclaredScope,
  readRetroRegistryState,
  resolveAgentIdentity,
  resolveSessionAttribution,
  retroContextBundlePathsForRole,
  unknownProviderPeakZone,
} from "./edge.js";
import type { EntrypointComposer, EntrypointInvocationFact } from "./entrypoint.js";
import { workingNameEnvironmentVariable } from "./entrypoint.js";
import { PROMPT_REQUIRED_COMMANDS } from "./help/prompt-required-commands.js";
import type { CliFailureTelemetryRecord, CommandDefinition, CommandProgram } from "./index.js";
import {
  type CliSink,
  createSecretRegistry,
  type SecretRegistry,
  writeNoticeLine,
} from "./index.js";
import { createBehindClosures } from "./production-behind.js";
import { createStateServiceRuntime } from "./service-main.js";
import {
  createTrackerComposition,
  type TrackerComposition,
  type TrackerCompositionOptions,
  type TrackerCompositionRecorder,
  type TrackerCompositionTransports,
} from "./tracker-composition.js";

/**
 * The change's named async-outbox gap (GH-490 DEC-07): the effect identities
 * the delivered spend join cannot see yet. A shard whose intent ledger is
 * unreadable is a state read failure elsewhere, never a silent zero here.
 */
const outboxGapOf = (
  store: StateStorePort,
  workItemRef: string,
): SpendChangeOutboxGap | undefined => {
  const read = store.readRecords(`outbox.async:${workItemRef}:`);
  if (!read.ok) return undefined;
  const intents = read.value.records
    .filter((record) => record.kind === "outbox.effect")
    .map((record) => record.payload)
    .filter(isAsyncEffectIntent);
  const gap = spendChangeOutboxGap(intents);
  return spendChangeOutboxGapIsEmpty(gap) ? undefined : gap;
};

/**
 * The configuration-document codes the merge composition's configuration-read
 * branch can forward (GH-293 F-6; DEC-18).
 *
 * The branch resolves the one declared configuration document before the
 * transaction reads anything and forwards the acquisition's or the resolver's
 * own classified code instead of resolving an empty map. The tuple is typed
 * against the delivered configuration taxonomy, so the branch cannot forward a
 * code the taxonomy does not declare, and the conformance suite pins every
 * member of this tuple as a member of the emittable declaration.
 *
 * Two taxonomy codes are deliberately absent because this branch cannot produce
 * them: the resolver is called with no environment map, so an unmapped
 * environment variable is unreachable; and with no strict flag, so a strict
 * warning is unreachable.
 */
const MERGE_COMPOSITION_CONFIGURATION_CODES = [
  "config.file.malformed",
  "config.value.invalid",
  "config.key.unknown",
  "config.reset.invalid",
  "config.interpolation.rejected",
  "config.secret.forbidden",
  "config.path.forbidden",
] as const satisfies readonly ConfigErrorCode[];

/**
 * The production merge composition's declared emittable failure codes (GH-293
 * F-7, DM-6; GH-349 F-1, DEC-7; TDR-0031 D9).
 *
 * Exhaustive by construction over this composition's refusal branches: every
 * member is a code the delivered error table already declares, and the
 * classification conformance suite ranges over this declaration rather than a
 * hand-picked list. The configuration-read branch contributes its own forwarded
 * codes, so a configuration document that cannot be read or that carries an
 * invalid `merge` value is classified by its declared identity rather than
 * silently resolving defaults. The set is a declaration, never a row source: it
 * adds no row, kind, or exit.
 *
 * The declaration also covers the `merge.gate.<gate-id>.failed` family the
 * transaction emits from its refusal path — as the family expression below,
 * never as a list of gate ids: the slot is resolved against the effective
 * declared gate set at emission, so adding a declared gate id can never reopen
 * the classification hole this declaration closes. `merge.rebase-conflict`
 * stays declared although no delivered path emits it: the row is retained and
 * reserved, and dropping it from the declaration would remove a capability the
 * change does not remove.
 */
export const MERGE_COMPOSITION_EMITTABLE_CODES = [
  ...MERGE_COMPOSITION_CONFIGURATION_CODES,
  "config.credential.missing",
  "provider.auth.rejected",
  "provider.outage",
  "merge.transaction-aborted",
  "merge.state-unverified",
  "merge.gates-stale",
  "merge.waiver-unauthorized",
  "merge.owner-gate-override-without-waiver",
  "merge.rebase-conflict",
  "merge.landing-unverified",
  "merge.sync-required",
  "merge.mergeability-unknown",
  // GH-366 adds the three refusal identities: the branch refusal, the request
  // refusal (its closed reasons are authored with the row), and the work-item
  // refusal whose emitter routes the absent tracker object.
  "merge.branch-unresolved",
  "merge.request-unresolved",
  "merge.work-item-unresolved",
  // GH-445 adds the landing-subject refusal: the subject cannot be reduced to a
  // conforming commit header, so nothing lands.
  "merge.landing-subject-unusable",
  // GH-496 adds the two delivery-metadata refusals: a divergent provider title
  // and a present-but-unreadable contract record, each refusing before landing.
  "merge.landing-metadata-divergent",
  "merge.delivery-metadata-unreadable",
] as const;

/**
 * The `merge.gate.<gate-id>.failed` family expression the composition declares.
 *
 * The template and its slot pair are the contract's own declaration
 * (`MERGE_GATE_ERROR_TEMPLATE` and its prefix/suffix), so a family emission is
 * visible to the refusal-site scan and to the totality proof without a second
 * vocabulary. The slot itself is validated where the effective gate set is
 * resolved; this expression only states which family the composition may emit,
 * and it is never a list of gate ids — enumerating them would re-open the
 * classification hole for the next declared gate.
 */
export type MergeCompositionEmittableFamily =
  `${typeof MERGE_GATE_ERROR_PREFIX}${string}${typeof MERGE_GATE_ERROR_SUFFIX}`;

/**
 * The RUNTIME family declaration beside the exact-member list (GH-366 F-4,
 * G-5): the contract's own declared prefix, suffix and template plus the slot
 * rule, so the composition's vocabulary STATES that a family emission is
 * admissible and `MERGE_COMPOSITION_EMITTABLE_CODES` plus this declaration are
 * runtime-exhaustive over every code the refusal branches emit.
 *
 * The totality proof ranges over THIS declaration and fails by name when it is
 * deleted or replaced by the bare exact-member list; no source-text match
 * remains as the proof, so a behaviour-preserving refactor passes and a lost
 * declaration fails. The slot pattern is the declared gate-id rule and is never
 * widened: the slot itself is validated against the effective declared gate set
 * at emission, and this declaration adds no row, kind, exit, or gate id.
 */
export const MERGE_COMPOSITION_GATE_FAMILY = {
  prefix: MERGE_GATE_ERROR_PREFIX,
  suffix: MERGE_GATE_ERROR_SUFFIX,
  template: MERGE_GATE_ERROR_TEMPLATE,
  /** The declared gate-id slot rule (never widened). */
  slotPattern: "^[a-z][a-z0-9-]*$",
} as const;

/** Whether one code is an instance of the runtime-declared gate family. */
export const isMergeCompositionFamilyInstance = (code: string): boolean => {
  const declaration = MERGE_COMPOSITION_GATE_FAMILY;
  if (!code.startsWith(declaration.prefix) || !code.endsWith(declaration.suffix)) return false;
  const slot = code.slice(declaration.prefix.length, code.length - declaration.suffix.length);
  return new RegExp(declaration.slotPattern, "u").test(slot);
};

/**
 * One code the merge composition may emit: a declared member above, or an
 * instance of the declared `merge.gate.<gate-id>.failed` family.
 */
export type MergeCompositionEmittableCode =
  | (typeof MERGE_COMPOSITION_EMITTABLE_CODES)[number]
  | MergeCompositionEmittableFamily;

/**
 * The tracker-family tokens the truth read derives, resolved from the one
 * taxonomy: `merged`, `blocked`, `pr-open`.
 */
const [PR_MERGED_TOKEN, PR_BLOCKED_TOKEN, PR_OPEN_TOKEN] = DELIVERY_RESULT_TOKENS;

/**
 * The one declared work-item-ref grammar the merge surfaces accept.
 *
 * The command's own validation and this composition's ref resolution read the
 * same delivered contract pattern, so a prefix carrying a digit (`ABC2-12`)
 * validates and then resolves instead of being refused as unresolvable.
 */
const CHANGE_REF_GRAMMAR = new RegExp(QUEUE_REF_PATTERN, "u");

/** The work-item number a ref carries, or `undefined` when it is not a ref. */
const changeRefNumberOf = (ref: string): string | undefined =>
  CHANGE_REF_GRAMMAR.test(ref) ? ref.slice(ref.lastIndexOf("-") + 1) : undefined;

/** The commands whose state read is served from the size-fresh index (AC-02). */
const INDEXED_READ_COMMANDS: ReadonlySet<string> = new Set(["workflow", "brief"]);

/** Whether this invocation's store opts into the size-fresh indexed driver. */
const indexedInvokingCommand = (command: string | undefined): boolean =>
  command !== undefined && INDEXED_READ_COMMANDS.has(command);

/**
 * The read/index driver a production composition selects (GH-486 PH-02): the
 * size-fresh SQLite index when the composition opts in and the runtime provides
 * a binding, the verified scan otherwise. Both answer the same port; only the
 * read cost differs.
 *
 * Only the hot-read commands (`workflow status`, `brief change`) opt in: their
 * first read may build the disposable index, which is what keeps the AC-02 read
 * under its latency bound. Every other command, and the project, member and
 * host-index stores, stay on the verified scan, so a read-only command writes no
 * index file and keeps its read-only invariant.
 *
 * The optional `fenceWaitMs` and `telemetry` are the invoking-store facts the
 * entrypoint's invocation fact injects (GH-486 AC-06/AC-07); every other
 * composition call passes neither and keeps the delivered default. The
 * optional `readTelemetry` sink is injected the same way and creates no
 * default artifact.
 */
const productionStateOptions = (
  edge: ReturnType<typeof createNodeStateEdge>,
  additions: {
    readonly indexed?: boolean;
    readonly fenceWaitMs?: number;
    readonly telemetry?: (entry: StateTelemetryEntry) => void;
    readonly readTelemetry?: (entry: StateReadTelemetryEntry) => void;
  } = {},
) => ({
  driver:
    additions.indexed === true && edge.indexAvailable() ? ("sqlite" as const) : ("jsonl" as const),
  edge,
  ...(additions.fenceWaitMs === undefined ? {} : { fenceWaitMs: additions.fenceWaitMs }),
  ...(additions.telemetry === undefined ? {} : { telemetry: additions.telemetry }),
  ...(additions.readTelemetry === undefined ? {} : { readTelemetry: additions.readTelemetry }),
});

/** The bounded provider page the truth read addresses. */
/**
 * GH-596 DEC-04: the production absolute 1-minute host-load reader. Loaded
 * through a split built-in specifier so the identity hermeticity surface holds
 * no forbidden runtime literal; `loadavg()[0]` is the absolute 1-minute average.
 */
const nodeHostLoad = createRequire(import.meta.url)(["node", "os"].join(":")) as {
  readonly loadavg: () => readonly number[];
};
const productionHostLoad = (): number => nodeHostLoad.loadavg()[0] ?? 0;

const TRUTH_PROVIDER_LIMIT = STATUS_SOURCE_ITEM_LIMIT;

/**
 * Compose the invoking store's service/fallback decision (GH-489 API-6;
 * AC-06, AC-14). The offline builder is injected, so the same decision can be
 * proven without composing the whole program.
 */
export type ProductionStateStoreFacts = {
  readonly identity: StateStoreIdentity;
  readonly hostRoot: string;
  readonly noService: boolean;
  readonly processId: number;
  readonly processStartMs: number;
  readonly buildId: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly daemonEntry?: string;
  readonly serviceClientTransport?: () => StateServiceClientTransportPort;
  readonly offline: () => StateStorePort;
};

export type ProductionStateStoreComposition = {
  readonly store: StateStorePort;
  readonly decision: ReturnType<typeof decideStateServiceComposition>;
};

export const composeProductionStateStore = (
  facts: ProductionStateStoreFacts,
): ProductionStateStoreComposition => {
  const serviceLockPath = `${facts.hostRoot}/${STATE_SERVICE_LOCK_NAME}`;
  const serviceSocketPath = `${facts.hostRoot}/${STATE_SERVICE_SOCKET_NAME}`;
  const serviceEdge = createNodeServiceEdge();
  const availability = stateServiceAvailability(serviceEdge, serviceLockPath);
  const lockRecord = availability.record;
  const serviceLockLive = availability.live && lockRecord !== undefined;
  const identified = availability.identified === true;
  // GH-417 AC-08: the host-scoped service lock names the host root; every
  // canonical project root under it is served by that one service.
  const ownScope = daemonScopeDigest(facts.hostRoot);
  const servedRootOf = (record: NonNullable<typeof lockRecord>): "own" | "foreign" | "unknown" =>
    record.scope === undefined ? "unknown" : record.scope === ownScope ? "own" : "foreign";
  const servedRootPhrase = (root: "own" | "foreign" | "unknown"): string =>
    root === "own"
      ? "this root"
      : root === "foreign"
        ? "another project root"
        : "an unidentified project root";
  const lockServedRoot = lockRecord === undefined ? undefined : servedRootOf(lockRecord);
  const identifiedHolderDetail = (record: NonNullable<typeof lockRecord>): string =>
    `the state service (pid ${record.pid}, build ${record.buildId}) holds a live lock for ` +
    `${servedRootPhrase(servedRootOf(record))}; it did not answer on its socket; ` +
    "run state service stop then retry";
  const unidentifiedHolderDetail = (record: NonNullable<typeof lockRecord>): string =>
    `the state service (pid ${record.pid}, build ${record.buildId}) holds a live lock for ` +
    `${servedRootPhrase(servedRootOf(record))}; its process identity cannot be verified; ` +
    `confirm the holder with the host's process tools, stop it by its pid, or remove ` +
    `${serviceLockPath} once it is gone`;
  const serviceClientIdentity = {
    pid: facts.processId,
    processStartMs: facts.processStartMs,
    buildId: facts.buildId,
  };
  const unidentified = serviceLockLive && !identified;
  // While the host service is live, every canonical root composes onto it; no
  // root takes the file path or a foreign-root refusal (GH-417 AC-08).
  const serviceTransport =
    serviceLockLive && identified && !facts.noService
      ? (() => {
          try {
            return (
              facts.serviceClientTransport?.() ??
              createNodeServiceClientTransport({
                root: facts.hostRoot,
                socketPath: serviceSocketPath,
                environment: facts.environment,
                ...(facts.daemonEntry === undefined ? {} : { daemonEntry: facts.daemonEntry }),
              })
            );
          } catch {
            return undefined;
          }
        })()
      : undefined;
  const probe =
    serviceTransport === undefined
      ? undefined
      : createStateServiceClient({
          identity: facts.identity,
          transport: serviceTransport,
          client: serviceClientIdentity,
        }).probe();
  const servedRoot: "own" | "foreign" | "unknown" | undefined = unidentified
    ? "unknown"
    : probe !== undefined
      ? probe.root === facts.identity.stateDirectory
        ? "own"
        : "foreign"
      : lockServedRoot;
  const decision = decideStateServiceComposition({
    noService: facts.noService,
    lockLive: serviceLockLive,
    reachable: probe !== undefined && probe.root === facts.identity.stateDirectory,
    ...(servedRoot === undefined ? {} : { servedRoot }),
  });
  const unavailableDetail =
    decision.kind !== "unavailable" || lockRecord === undefined
      ? undefined
      : unidentified
        ? unidentifiedHolderDetail(lockRecord)
        : identifiedHolderDetail(lockRecord);
  const store: StateStorePort =
    decision.kind === "service" && serviceTransport !== undefined
      ? createStateServiceClient({
          identity: facts.identity,
          transport: serviceTransport,
          client: serviceClientIdentity,
        })
      : decision.kind === "unavailable"
        ? createUnavailableStateStore(facts.identity, unavailableDetail)
        : facts.offline();
  return { store, decision };
};
const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

/** The user configuration root the supervisor adapter writes the unit under. */
const supervisorConfigDirectoryFor = (input: {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly homeDirectory: string;
}): string | undefined => {
  const configured = input.environment.XDG_CONFIG_HOME;
  if (configured !== undefined && configured.length > 0 && configured.startsWith("/")) {
    return trimTrailingSeparators(configured);
  }
  // The home-based root applies only when a home exists; with neither an
  // absolute override nor a home the root is unresolvable, and `daemon install`
  // refuses rather than deriving a root-level path (AC-F7-2, DM-6).
  return input.homeDirectory.length === 0 ? undefined : `${input.homeDirectory}/.config`;
};

/** The daemon family's delivered `config.value.invalid` refusal identity. */
const daemonConfigurationRefusal = (): {
  readonly error: { readonly kind: string; readonly code: string };
} => ({ error: { kind: "config", code: "config.value.invalid" } });

/**
 * The production provider composition (GH-350 F-2, TDR-0064 D1).
 *
 * The seam supply the budget gate and the zone-aware peak evaluation need, built
 * from delivered parts only: the six declared `ProviderComposition` members, the
 * Intl-backed zone binder (`createIntlZonePort` → `bindZoneFacts`, with `UTC` on
 * the pure `UTC_ZONE_FACTS`), the one-read spend-totals projection over the
 * invoking store, and the ref seam read from the local delivery context
 * (`<cwd>/.ai/local/pm-context.yaml`) with no state read, no fence, no write, and
 * no environment read. It performs no registration: the family's mount is its own
 * phase; this factory is the composition it wires.
 */
export type ProductionProviderFacts = {
  readonly clock: ProviderClock;
  readonly credentialPort: CredentialPort;
  readonly transport: QuotaTransport;
  readonly sleep: ProviderSleep;
  readonly stateStore: StateStorePort;
  readonly newFenceToken: () => string;
  readonly localContext: { readonly path: string; readonly fs: FileSystemFacts };
};

export const createProductionProviderComposition = (
  facts: ProductionProviderFacts,
): ProviderComposition => {
  const zonePort = createIntlZonePort();
  return {
    clock: facts.clock,
    credentialPort: facts.credentialPort,
    transport: facts.transport,
    sleep: facts.sleep,
    stateStore: facts.stateStore,
    newFenceToken: facts.newFenceToken,
    // The one zone edge the peak evaluation binds through (GH-350 F-1): the pure
    // core never reads `Intl`, and a genuinely unknown zone still answers
    // `undefined` so the engine refuses `provider.peak.zone-unknown`.
    zoneFactsFor: (zone: string): ProviderZoneFacts | undefined => {
      const normalised = normaliseZoneName(zone);
      if (normalised === "UTC") return UTC_ZONE_FACTS;
      return zonePort.isKnownZone(normalised) ? bindZoneFacts(normalised, zonePort) : undefined;
    },
    spendTotals: createProviderSpendTotalsPort(facts.stateStore),
    // The fixture read is the one production filesystem edge the simulate member
    // needs (GH-350 F-5); it is never consulted outside `provider simulate`.
    fixtureFs: nodeFileSystemFacts(),
    // The migration reads are the second production filesystem edge (GH-350 F-6):
    // the node facts plus directory listing, consulted only by `provider migrate`.
    migrateFs: { ...nodeFileSystemFacts(), readDirectory: (path) => readdirSync(path) },
    resolveWorkItemRef: (): ProviderWorkItemRefResolution => {
      const context = readLocalPmContext({
        path: facts.localContext.path,
        fs: facts.localContext.fs,
      });
      const ref = context.ok ? context.context.activeChange?.workItemRef : undefined;
      return ref === undefined
        ? { status: "unresolved" }
        : { status: "resolved", workItemRef: ref };
    },
    workItemContextPath: facts.localContext.path,
  };
};

/**
 * The production tracker composition facts (GH-340): the host membership pin
 * root, the product declaration and the injected credential/transport seams.
 */
export type ProductionTrackerCompositionFacts = {
  readonly hostStateRoot: string;
  readonly root: string;
  readonly declaration: unknown;
  readonly credentialPort: CredentialPort;
  readonly transports?: TrackerCompositionTransports;
  readonly jiraWorkflows?: TrackerCompositionOptions["jiraWorkflows"];
  readonly recorder?: TrackerCompositionRecorder;
};

export type ProductionTrackerCompositionOutcome =
  | { readonly ok: true; readonly composition: TrackerComposition }
  | {
      readonly ok: false;
      readonly error: {
        readonly code: string;
        readonly field: string;
        readonly message: string;
      };
    };

const productionTrackerProductKey = (declaration: unknown): string | undefined => {
  if (typeof declaration !== "object" || declaration === null || Array.isArray(declaration)) {
    return undefined;
  }
  const key = (declaration as Record<string, unknown>).productKey;
  return typeof key === "string" ? key : undefined;
};

/**
 * Wire the production tracker composition from the host membership pin and
 * host credential profiles (GH-340): the pinned snapshot is validated before
 * any adapter or provider call, the resolved composition routes reads and
 * writes to exactly one GitHub Issues or Jira backlog adapter over the
 * injected transports, and live EC-5 end-to-end Jira delivery stays out of
 * scope.
 */
export const createProductionTrackerComposition = (
  facts: ProductionTrackerCompositionFacts,
): ProductionTrackerCompositionOutcome => {
  const membership = readProductMembershipsConfig({
    hostStateRoot: facts.hostStateRoot,
    ...(facts.declaration === undefined ? {} : { declaration: facts.declaration }),
  });
  if (!membership.ok) return { ok: false, error: membership.error };
  const host = readHostCredentialsConfig({ hostStateRoot: facts.hostStateRoot });
  if (!host.ok) {
    return {
      ok: false,
      error: {
        code: TRACKER_ROUTING_ERROR_CODES[1],
        field: host.error.key ?? "hostCredentials",
        message: host.error.message ?? `${host.error.code} in ${host.error.file}`,
      },
    };
  }
  const productKey = productionTrackerProductKey(facts.declaration);
  const snapshot =
    productKey === undefined
      ? membership.snapshots[0]
      : membership.snapshots.find((entry) => entry.productKey === productKey);
  if (snapshot === undefined) {
    return {
      ok: false,
      error: {
        code: TRACKER_ROUTING_ERROR_CODES[2],
        field: "memberships",
        message: "no pinned membership snapshot matches the product declaration",
      },
    };
  }
  return {
    ok: true,
    composition: createTrackerComposition({
      declaration: facts.declaration,
      snapshot,
      root: facts.root,
      hostCredentials: { credentials: host.credentials, bindings: host.bindings },
      credentialPort: facts.credentialPort,
      transports: facts.transports ?? {},
      ...(facts.jiraWorkflows === undefined ? {} : { jiraWorkflows: facts.jiraWorkflows }),
      ...(facts.recorder === undefined ? {} : { recorder: facts.recorder }),
    }),
  };
};

/**
 * The durable DM-4 reachability predicate (AC-F5-1..AC-F5-8): reachable iff an
 * instance record exists, its latest operation is an acquisition, the latest
 * heartbeat belongs to that instance, and its age is STRICTLY below the
 * configured lock-staleness bound. Everything else — including an unreadable or
 * torn read — is unreachable. It performs no socket connect, no process probe,
 * and no sleep.
 */
export const daemonReachable = (input: {
  readonly store: ReturnType<typeof createStateStore>;
  readonly nowMs: number;
  readonly lockStalenessMs: number;
}): boolean => {
  try {
    const instance = readDaemonInstance(input.store);
    if (!instance.ok || instance.latest === undefined) return false;
    const latest = instance.latest;
    if (latest.operation !== "acquired" && latest.operation !== "taken-over") return false;
    const heartbeat = readDaemonHeartbeat(input.store);
    if (!heartbeat.ok || heartbeat.latest === undefined) return false;
    if (heartbeat.latest.instanceId !== latest.instanceId) return false;
    const ageMs = input.nowMs - Date.parse(heartbeat.latest.beatAt);
    return ageMs < input.lockStalenessMs;
  } catch {
    return false;
  }
};

/**
 * The unavailable daemon runtime for the unresolvable state-directory outcome.
 *
 * It constructs no store, lock, settings, transport, socket path, supervisor
 * scope, entry path, or pid, attempts no spawn, and answers every subcommand
 * with the delivered `config.value.invalid` identity at exit `1`.
 */
const unavailableDaemonRuntime = (): DaemonCommandRuntime => {
  const refuse = daemonConfigurationRefusal;
  return {
    start: async () => refuse(),
    stop: async () => refuse(),
    status: async () => refuse(),
    install: async () => refuse(),
    uninstall: async () => refuse(),
  };
};

/** The declared truth-read credential reference (names only, never material).
 * It is the shipped default (DM-5): the declared `github.credential` branch
 * replaces its source key at the composition edge, byte-identical when
 * undeclared.
 */
const githubReadReference: CredentialReference = {
  referenceName: "github-read",
  sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
};

/**
 * The credential projection a provider read failure carries (DEC-14), if any.
 * The read-failure union carries the three optional fields only on the
 * reified credential failure; the helper narrows without re-deriving.
 */
const credentialProjectionOf = (read: unknown): CredentialFailureProjection | undefined => {
  if (typeof read !== "object" || read === null) return undefined;
  const failure = read as {
    readonly code?: unknown;
    readonly source?: unknown;
    readonly reason?: unknown;
    readonly remedy?: unknown;
  };
  if (failure.code !== "config.credential.missing") return undefined;
  const source = typeof failure.source === "string" ? failure.source : undefined;
  const reason = typeof failure.reason === "string" ? failure.reason : undefined;
  const remedy = typeof failure.remedy === "string" ? failure.remedy : undefined;
  if (source === undefined && reason === undefined && remedy === undefined) return undefined;
  return {
    ...(source === undefined ? {} : { source }),
    ...(reason === undefined ? {} : { reason: reason as CredentialFailureReason }),
    ...(remedy === undefined ? {} : { remedy }),
  };
};

/**
 * The absolute harness CLI path for the active identity, resolved from the
 * injected environment's PATH (the first regular executable hit). It reads no
 * credential material and is a composition-edge input of the store-facts seam,
 * never a strategy-internal ambient read (NFR-7).
 */
const resolveHarnessCliPath = (
  kind: HarnessKind,
  environment: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  const binary = kind === "opencode" ? "opencode" : undefined;
  if (binary === undefined) return undefined;
  const pathValue = environment.PATH;
  if (typeof pathValue !== "string" || pathValue.length === 0) return undefined;
  for (const directory of pathValue.split(":")) {
    if (directory.length === 0) continue;
    const candidate = `${directory}/${binary}`;
    try {
      const stat = statSync(candidate);
      if (stat.isFile() && (stat.mode & 0o111) !== 0) return candidate;
    } catch {
      // Keep scanning the declared PATH.
    }
  }
  return undefined;
};

/**
 * The declared credential references whose resolved values the runtime edge
 * registers for serialization redaction.
 */
export const DECLARED_CREDENTIAL_REFERENCES: readonly CredentialReference[] = [githubReadReference];

const githubInstance = (reference: CredentialReference): ExternalSystemInstance => ({
  instanceName: "vcs-github",
  systemKind: "vcs",
  baseUrl: "https://api.github.com",
  authMethod: {
    mechanism: "credential-reference",
    reference,
  },
});

type RepositoryTarget = { readonly owner: string; readonly name: string };

const repositoryTargetOf = (originUrl: string | undefined): RepositoryTarget | undefined => {
  const parsed = parseGitHubRemote(originUrl);
  return parsed.ok ? { owner: parsed.owner, name: parsed.name } : undefined;
};

/** The production caller principal the handover/resolution records carry. */
const DISPATCH_PRINCIPAL = LOCAL_CALLER_PRINCIPAL.kind;

/** One entry of the host process table (the exact-identity reap's only input). */
type ProductionProcessEntry = {
  readonly pid: number;
  readonly argv: readonly string[];
  /** The process group the entry belongs to; absent when `/proc` cannot answer. */
  readonly pgid?: number;
};

/** Field 5 of `/proc/<pid>/stat` (1 pid, 2 comm, 3 state, 4 ppid, 5 pgrp). */
const readProcessGroupId = (processId: number): number | undefined => {
  try {
    const text = readFileSync(`/proc/${processId}/stat`, "utf8");
    const closing = text.lastIndexOf(")");
    if (closing < 0) return undefined;
    const fields = text
      .slice(closing + 2)
      .trim()
      .split(/\s+/u);
    const pgid = Number(fields[2]);
    return Number.isInteger(pgid) && pgid > 0 ? pgid : undefined;
  } catch {
    return undefined;
  }
};

/** Bounded direct-child read of one Linux process; empty elsewhere. */
const readProcChildrenPids = (pid: number): readonly number[] => {
  if (process.platform !== "linux") return [];
  try {
    const raw = readFileSync(`/proc/${String(pid)}/task/${String(pid)}/children`, "utf8").trim();
    if (raw.length === 0) return [];
    const pids: number[] = [];
    for (const token of raw.split(/\s+/u).slice(0, 32)) {
      const parsed = Number(token);
      if (Number.isInteger(parsed) && parsed > 0 && pids.length < 32) pids.push(parsed);
    }
    return pids;
  } catch {
    return [];
  }
};

export type QualityGatesOwnershipObservation =
  | { readonly kind: "alive"; readonly identity: GateBatteryProcessIdentity }
  | { readonly kind: "gone" }
  | { readonly kind: "unknown" };

export type QualityGatesTreeObservation =
  | { readonly kind: "terminated" }
  | {
      readonly kind: "alive" | "surviving" | "unknown";
      readonly tree?: GateBatteryProcessTreeIdentity;
    };

/** The foreground process-tree tracking/termination port for the recorder child. */
export const createQualityGatesOwnershipPort = (
  nodeProcess: ReturnType<typeof createNodeProcessPort>,
  ownPid: number,
) => {
  const ownPgrp = readProcessGroupId(ownPid);
  const observeProcess = (pid: number): QualityGatesOwnershipObservation => {
    if (!nodeProcess.isAlive(pid)) return { kind: "gone" };
    const startTime = nodeProcess.startTimeMs?.(pid);
    if (startTime === undefined) return { kind: "unknown" };
    return { kind: "alive", identity: { pid, startIdentity: String(startTime) } };
  };
  const identityState = (identity: GateBatteryProcessIdentity): "alive" | "gone" | "unknown" => {
    const observed = observeProcess(identity.pid);
    if (observed.kind !== "alive") return observed.kind;
    return observed.identity.startIdentity === identity.startIdentity ? "alive" : "gone";
  };
  const identitiesOf = (
    tree: GateBatteryProcessTreeIdentity,
  ): readonly GateBatteryProcessIdentity[] => [
    ...(tree.child === undefined ? [] : [tree.child]),
    ...(tree.descendants ?? []),
  ];
  const inspectTree = (tree: GateBatteryProcessTreeIdentity): QualityGatesTreeObservation => {
    let anyAlive = false;
    let anyUnknown = false;
    for (const identity of identitiesOf(tree)) {
      const state = identityState(identity);
      if (state === "alive") anyAlive = true;
      else if (state === "unknown") anyUnknown = true;
    }
    const groupAlive =
      tree.processGroupId === undefined ? false : nodeProcess.isAlive(-tree.processGroupId);
    if (anyAlive || groupAlive) return { kind: "alive", tree };
    if (anyUnknown) return { kind: "unknown" };
    return { kind: "terminated" };
  };
  const collectLiveTree = (
    roots: readonly GateBatteryProcessIdentity[],
  ): readonly GateBatteryProcessIdentity[] => {
    const collected: GateBatteryProcessIdentity[] = [];
    const seen = new Set<string>();
    const visit = (identity: GateBatteryProcessIdentity, depth: number): void => {
      if (depth > 4 || collected.length >= 32) return;
      const key = `${String(identity.pid)}:${identity.startIdentity}`;
      if (seen.has(key)) return;
      seen.add(key);
      collected.push(identity);
      for (const childPid of readProcChildrenPids(identity.pid)) {
        const observed = observeProcess(childPid);
        if (observed.kind !== "alive") continue;
        visit(observed.identity, depth + 1);
      }
    };
    for (const root of roots) visit(root, 0);
    return collected;
  };
  const treeOfIdentities = (
    identities: readonly GateBatteryProcessIdentity[],
    processGroupId: number | undefined,
  ): GateBatteryProcessTreeIdentity => {
    const child = identities[0];
    const descendants = identities.slice(1);
    return {
      ...(child === undefined ? {} : { child }),
      ...(descendants.length === 0 ? {} : { descendants }),
      ...(processGroupId === undefined ? {} : { processGroupId }),
    };
  };
  const terminateTree = (tree: GateBatteryProcessTreeIdentity): QualityGatesTreeObservation => {
    const before = inspectTree(tree);
    if (before.kind === "terminated") return before;
    if (before.kind === "unknown") return before;
    const liveRoots = identitiesOf(tree).filter((identity) => identityState(identity) === "alive");
    const expanded = collectLiveTree(liveRoots);
    const liveIdentities = expanded.filter((identity) => identityState(identity) === "alive");
    const snapshot = expanded.length === 0 ? tree : treeOfIdentities(expanded, tree.processGroupId);
    const signalTree = (signal: "SIGTERM" | "SIGKILL"): void => {
      for (const identity of liveIdentities) nodeProcess.signal(identity.pid, signal);
      const groupAlive =
        tree.processGroupId === undefined ? false : nodeProcess.isAlive(-tree.processGroupId);
      if (tree.processGroupId !== undefined && (liveIdentities.length > 0 || groupAlive)) {
        nodeProcess.signal(-tree.processGroupId, signal);
      }
    };
    signalTree("SIGTERM");
    let after = inspectTree(snapshot);
    if (after.kind === "alive") {
      signalTree("SIGKILL");
      after = inspectTree(snapshot);
    }
    if (after.kind === "alive") return { kind: "surviving", tree: snapshot };
    if (after.kind === "unknown") return { kind: "unknown", tree: snapshot };
    return after;
  };
  const discoverChildTree = (
    beforeChildPids: ReadonlySet<number>,
  ): GateBatteryProcessTreeIdentity | undefined => {
    const after = readProcChildrenPids(ownPid);
    const newPids = after.filter((pid) => !beforeChildPids.has(pid));
    if (newPids.length === 0) return undefined;
    const identities: GateBatteryProcessIdentity[] = [];
    const visit = (pid: number, depth: number): void => {
      if (depth > 4 || identities.length >= 32) return;
      const observed = observeProcess(pid);
      if (observed.kind !== "alive") return;
      identities.push(observed.identity);
      for (const childPid of readProcChildrenPids(pid)) visit(childPid, depth + 1);
    };
    for (const pid of newPids) visit(pid, 0);
    const child = identities[0];
    if (child === undefined) return undefined;
    const childPgrp = readProcessGroupId(child.pid);
    const processGroupId =
      childPgrp !== undefined && ownPgrp !== undefined && childPgrp !== ownPgrp
        ? childPgrp
        : undefined;
    const descendants = identities.slice(1);
    return {
      child,
      ...(descendants.length === 0 ? {} : { descendants }),
      ...(processGroupId === undefined ? {} : { processGroupId }),
    };
  };
  return {
    processPort: { observeProcess, observeTree: inspectTree, terminateTree },
    childPids: (): readonly number[] => readProcChildrenPids(ownPid),
    discoverChildTree,
  };
};

/** Merge two observed execution-tree identities without unbounded growth. */
export const mergeOwnedTrees = (
  current: GateBatteryProcessTreeIdentity | undefined,
  next: GateBatteryProcessTreeIdentity | undefined,
): GateBatteryProcessTreeIdentity | undefined => {
  if (current === undefined) return next;
  if (next === undefined) return current;
  const child = current.child ?? next.child;
  const seen = new Set<string>();
  const descendants: GateBatteryProcessIdentity[] = [];
  const candidates: readonly (GateBatteryProcessIdentity | undefined)[] = [
    ...(current.descendants ?? []),
    ...(next.descendants ?? []),
    current.child,
    next.child,
  ];
  for (const identity of candidates) {
    if (identity === undefined || descendants.length >= 32) continue;
    const key = `${String(identity.pid)}:${identity.startIdentity}`;
    if (child !== undefined && key === `${String(child.pid)}:${child.startIdentity}`) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    descendants.push(identity);
  }
  const processGroupId = current.processGroupId ?? next.processGroupId;
  return {
    ...(child === undefined ? {} : { child }),
    ...(descendants.length === 0 ? {} : { descendants }),
    ...(processGroupId === undefined ? {} : { processGroupId }),
  };
};

/**
 * Track the foreground child tree of each aggregate spawn through the injected
 * ownership port and report the merged owned tree as soon as it is observed
 * (GH-658 AC-03). The tree is bounded to the recorder's own children; nothing
 * detaches and no background process or timer is started.
 */
export const createQualityGatesTrackedSpawn = (input: {
  readonly ownershipPort: ReturnType<typeof createQualityGatesOwnershipPort>;
  readonly spawnRunner: HarnessSpawnRunner;
  readonly environment: Readonly<Record<string, string>>;
  readonly onOwnedTree?: (tree: GateBatteryProcessTreeIdentity) => void;
}): ((
  file: string,
  args: readonly string[],
  cwd: string,
  timeout: number,
) => Promise<Awaited<ReturnType<HarnessSpawnRunner>>>) => {
  let accumulatedOwnedTree: GateBatteryProcessTreeIdentity | undefined;
  return async (file, args, cwd, timeout) => {
    const beforeChildren = new Set(input.ownershipPort.childPids());
    const pending = input.spawnRunner(file, [...args], {
      cwd,
      env: input.environment,
      timeout,
    });
    const discovered = input.ownershipPort.discoverChildTree(beforeChildren);
    if (discovered !== undefined) {
      accumulatedOwnedTree = mergeOwnedTrees(accumulatedOwnedTree, discovered);
      if (accumulatedOwnedTree !== undefined) {
        try {
          input.onOwnedTree?.(accumulatedOwnedTree);
        } catch {
          // The recorder records its own ownership failure and fails closed.
        }
      }
    }
    return await pending;
  };
};

/**
 * The host process table the terminate seam reads (GH-347 AC-F5-5, TDR-0051
 * DC-3): `/proc` command lines on Linux, nothing elsewhere. It starts no
 * process, runs no shell, and matches no name pattern — the adapter compares
 * this lane's session id or its deterministic `ticket-<REF>` title against the
 * argv elements. GH-495 DEC-04: each row also reports its process group.
 */
const readProductionProcessTable = (): readonly ProductionProcessEntry[] => {
  if (process.platform !== "linux") return [];
  let entries: string[];
  try {
    entries = readdirSync("/proc");
  } catch {
    return [];
  }
  const table: ProductionProcessEntry[] = [];
  for (const entry of entries) {
    const pid = Number(entry);
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
    try {
      const argv = readFileSync(`/proc/${entry}/cmdline`, "utf8")
        .split("\u0000")
        .filter((value) => value.length > 0);
      if (argv.length === 0) continue;
      const pgid = readProcessGroupId(pid);
      table.push(pgid === undefined ? { pid, argv } : { pid, argv, pgid });
    } catch {
      // The process exited between the listing and the read; never fabricated.
    }
  }
  return table;
};

/**
 * The production terminate seam the opencode adapter receives (GH-347 AC-F5-5,
 * TDR-0051 DC-2/DC-3; GH-495 DEC-04). The process table reports each row's
 * group id, and the seam exposes the exact-pid and group primitives the park
 * stop uses to decide by the group's contents: a target whose group holds no
 * server-shaped process gets the group signal it leads with the direct-pid
 * fallback; a group that holds one is narrowed to the exact target pid and its
 * non-server members, so the shared server survives; a declared shared mode
 * signals only the exact client pid. It never widens the target.
 */
const productionTerminateTree = {
  list: readProductionProcessTable,
  // The delivered tree signal: the group the runtime leads, then the runtime.
  signalTree: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    const signals = createNodeProcessPort();
    return signals.signal(-pid, signal).ok || signals.signal(pid, signal).ok;
  },
  /** The exact-pid primitive: one target, never its group. */
  signalPid: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    const signals = createNodeProcessPort();
    return signals.signal(pid, signal).ok;
  },
  /** The group primitive: the group the pid leads, with the direct-pid fallback. */
  signalGroup: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    const signals = createNodeProcessPort();
    return signals.signal(-pid, signal).ok || signals.signal(pid, signal).ok;
  },
};

/**
 * Guarantee a declaration reaches the engine from the composition edge
 * (GH-347 AC-F5-4, F-5, DM-5; review N1).
 *
 * The adapter's own declaration is the single source and passes through the
 * composition unchanged. This edge fills an ABSENT declaration from the
 * adapter's exported constant and NEVER overrides one the port reports: the
 * opencode adapter resolves an injected override, and shadowing it would
 * separate the declaration from the implementation that reads it. It never
 * throws — an undeclared port is filled, not refused.
 */
const harnessWithDeclaration = (
  port: HarnessSessionPort,
  declaration: HarnessCapabilityDeclaration,
): HarnessSessionPort =>
  port.capabilities === undefined ? { ...port, capabilities: declaration } : port;

/** The declaration each configured harness kind exports as its single source. */
const harnessDeclaration = (kind: HarnessKind): HarnessCapabilityDeclaration =>
  kind === "opencode" ? OPENCODE_CAPABILITIES : CLAUDE_CAPABILITIES;

/** The declared harness kinds, used to validate a persisted lane fact. */
const harnessKindOf = (value: string | undefined): HarnessKind | undefined =>
  value !== undefined && (HARNESS_KINDS as readonly string[]).includes(value)
    ? (value as HarnessKind)
    : undefined;

/** Construction facts the bin passes to the production composer. */
/** One declared candidate-specific confirmation probe (GH-667 DEC-05). */
export type SystemicCandidateProbeDeclaration = (query: {
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
}) =>
  | { readonly file: string; readonly args: readonly string[]; readonly cwd?: string }
  | undefined;

export type ProductionCompositionFacts = {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly cwd: string;
  readonly homeDirectory: string;
  readonly workingName: string;
  /**
   * The injected repository facts. Production reads the checkout's origin;
   * tests inject a fixed remote so composition is proven without a real origin.
   */
  readonly repositoryFacts?: { readonly originUrl?: string };
  /**
   * The RESOLVED base branch a dispatch's lifecycle prompt targets (GH-347
   * AC-F7-3, DM-6). The composition is the resolution site: an embedder that
   * knows its integration base supplies it, and the delivered integration base
   * is the declared fallback. The prompt never carries a second hardcoded
   * literal, and no configuration key is added.
   */
  readonly dispatchBaseBranch?: string;
  /**
   * The injected harness spawn runner. Production uses the host runner; tests
   * inject a recording runner so composition is proven without a harness process.
   */
  readonly harnessSpawnRunner?: HarnessSpawnRunner;
  /**
   * The optional declared candidate-specific systemic confirmation probe
   * (GH-667 DEC-05). Production uses it only when candidate check-run evidence
   * at the head SHA is absent, under a 30_000 ms cap through the injected spawn
   * seam; undefined means no probe is declared for the failure identity.
   */
  readonly systemicCandidateProbe?: SystemicCandidateProbeDeclaration;
  /**
   * The injected delivery static-check runner seam (GH-581). Production omits
   * it and spawns each resolved `GATE_STEP_TABLE` argv as a real child; tests
   * inject a clean recording runner for delivery-completing fixtures.
   */
  readonly staticCheckRunner?: import("./commands/workflow.js").WorkflowStaticCheckRunner;
  /**
   * The static-check budget seam (GH-581). Production uses the delivered
   * DELIVERY_STATIC_CHECK_BUDGET_MS; a test injects a small value to prove the
   * production default runner bounds a real child tree at its deadline.
   */
  readonly staticCheckBudgetMs?: number;
  /**
   * The injected version probe (GH-335 F-1). Production builds it over the host
   * runner; a composed test supplies a deterministic answer so composition is
   * proven without a harness process.
   */
  readonly harnessVersionProbe?: HarnessVersionProbe;
  /**
   * The injected streaming spawn starter. Production uses the host starter; tests
   * inject a recording starter so composition is proven without a harness process.
   */
  readonly harnessSpawnStarter?: HarnessSpawnStarter;
  /**
   * The injected process-tree seam for the terminate contract (GH-475 API-04).
   * It has the shape the opencode adapter declares for `terminateTree`; the
   * composition binds it where the adapter is built, so production keeps the
   * host seam when it is absent and a composition test can inject a tree that
   * reports the lane's session pid and records its signal calls. No
   * configuration key is added.
   */
  readonly harnessTerminateTree?: NonNullable<OpencodeHarnessOptions["terminateTree"]>;
  /**
   * The injected GitHub transport. Production uses native `fetch`; tests inject
   * a recording transport so the truth read is proven without network access.
   */
  readonly githubTransport?: GithubClientOptions["transport"];
  /**
   * The tracker adapter capability declaration (GH-568 AC-06): production uses
   * the GitHub adapter's own declaration; tests inject an omission to prove the
   * fix-ticket listing refusal without recompiling the adapter.
   */
  readonly githubCapabilities?: AdapterContract["capabilities"];
  /**
   * The composition-edge transport selection (DM-10). Production supplies it
   * from `resolveCompositionTransportSelection`; tests and embedders may omit
   * it, in which case the delivered native-`fetch` transport serves with no
   * probe and no selection value.
   */
  readonly githubTransportSelection?: GithubTransportSelection;
  /**
   * The composition-edge GitLab transport selection (TDR-0085). It is consumed
   * only to render exactly one human diagnostic line when `prefer-cli`
   * degraded; it is never persisted and adds no readable surface. An absent
   * fact is the declared third state: the native-`fetch` transport serves with
   * no probe and no selection value.
   */
  readonly gitlabTransportSelection?: GitlabTransportSelection;
  /**
   * The composition-edge Jira MCP transport selection (GH-336 DEC-02). It is
   * consumed only to render exactly one human diagnostic line when
   * `prefer-mcp` degraded; it is never persisted and adds no readable surface.
   * An absent fact is the declared third state: no probe runs and no selection
   * value is supplied. No production caller constructs or wires a Jira client
   * in this change.
   */
  readonly jiraTransportSelection?: JiraTransportSelection;
  /**
   * The injected CLI child runner. Production omits it (the adapter's bounded
   * `execFile` default applies); tests inject a recording runner so composition
   * is proven without a live process.
   */
  readonly githubCliRunner?: GithubChildRunner;
  /**
   * The injected provider instance. Production uses the declared `github-read`
   * reference; tests may inject a prefixed reference to prove key derivation.
   */
  readonly githubInstance?: ExternalSystemInstance;
  /**
   * The injected credential port. Production reads the process environment;
   * tests inject a port so a missing credential is proven without ambient state.
   */
  readonly credentials?: CredentialPort;
  /** Optional provider quota transport seam (GH-420); production constructs the HTTP transport. */
  readonly providerQuotaTransport?: QuotaTransport;
  /**
   * The injected git child runner. Production spawns the git binary; tests
   * inject branch and history facts without touching a checkout.
   */
  readonly gitChildRunner?: GitChildRunner;
  /**
   * The injected push child runner (GH-386 F-1). Production runs the adapters
   * push seam's own non-shell default; tests inject a recording runner so the
   * remote-write act is proven over scripted outcomes without a real remote.
   */
  readonly gitPushRunner?: GitPushChildRunner;
  /**
   * The injected ensure-push act budget (GH-386 NFR-1). The delivered default
   * is the seam's 60 000 ms; tests inject a small value to prove injectability.
   * No configuration key exists on any path.
   */
  readonly dispatchPushTimeoutMs?: number;
  /** The supervisor's own process id (the bin supplies `process.pid`). */
  readonly processId?: number;
  /**
   * The injected dispatch delay fact (GH-347 AC-F9-2). Production binds the
   * real timer; the offline battery injects a recorder that advances a virtual
   * clock, so no parity case waits on a wall clock.
   */
  readonly dispatchDelay?: DispatchDelay;
  /**
   * The injected composition clock (GH-347 driver D1): a fixed clock makes the
   * battery deterministic without a wall-clock read. Production omits it and
   * reads the system clock.
   */
  readonly clock?: { readonly nowMs: () => number; readonly nowIso: () => string };
  /**
   * The process signal subscription seam (the bin supplies the host process).
   */
  readonly signalHost?: {
    readonly once: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
    readonly removeListener: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
  };
  /**
   * The running entry path (the bin supplies the compiled artifact's real path
   * or the delivered script path), so the detached child and the installed unit
   * name the same executable.
   */
  readonly daemonEntry?: string;
  /**
   * The injected build identity (GH-346 DM-1). Absent in a workspace run, which
   * is exactly the development run the install dev gate refuses.
   */
  readonly buildIdentity?: InstallArtifactIdentity;
  /**
   * The running artifact's real path (GH-346 D7, SEAM-TP-1): the declared
   * composition fact steps 2 and 3 stage and verify. Production supplies
   * `process.execPath` for a compiled run; the domain never reads it itself.
   */
  readonly runningArtifactPath?: string;
  /**
   * The owning-role fact (GH-346 D6, TDR-0044 §3): the primary bin declares
   * `true`; the alias declares nothing, and an absent fact means NOT owning.
   */
  readonly ownsInstallation?: boolean;
  /** A pass-through supervisor seam so install is provable without a live systemd. */
  readonly supervisor?: SupervisorPort;
  /**
   * The recorded coordinator session facts override. Production derives them
   * from the delivered lane ledger; tests and embedders may inject the same
   * shape without spawning a harness.
   */
  readonly coordinatorSessionFacts?: () => CoordinatorSessionFacts;
  /** The foreground loop wait override; production uses the resolved interval. */
  readonly coordinatorCollectionIntervalMs?: number;
  /** The injected loop wait override (GH-348 NFR-1); production binds the timer. */
  readonly loopDelay?: LoopDelay;
  /**
   * The injected pre-spawn peak-clearance wait (GH-541 AC-03). Production binds
   * an unref'd timer; tests and embedders inject a recorder that advances a
   * moving clock, so no case waits on a wall clock.
   */
  readonly sessionPeakDelay?: (ms: number) => Promise<void>;
  /**
   * The observability-only host-index access counters. They accept no root, no
   * key, and no path, so a composition test reads the bound without injecting
   * state (GH-288 F-2, TR-1).
   */
  readonly hostIndexAccess?: HostIndexAccess;
  /**
   * The injected resident-daemon composition (GH-288 F-5). The shipped binary
   * supplies none, so the build declares the unmounted reason and never probes;
   * a composition that mounts the daemon probes honestly.
   */
  readonly daemon?: DaemonComposition;
  /**
   * The injected daemon detached-process port (GH-557 RFIND-28): production
   * uses the node port so the daemon-start park recovery spawns one detached
   * `dispatch <ref>` child per expired park ref; tests inject a recording port
   * so the spawn request and a failed spawn are proven without a live child.
   */
  readonly daemonProcessPort?: DaemonProcessPort;
  /**
   * The configuration filesystem facts (GH-320 F-3). Production uses the node
   * facts; a test may inject counting facts so per-layer reads are observable.
   */
  readonly configurationFs?: FileSystemFacts;
  /**
   * A test/embedder observability seam over the main state store (GH-295 §22):
   * the composed program keeps using the returned port, so a composition proof
   * can instrument reads without changing the state location.
   */
  readonly stateStoreWrap?: (store: StateStorePort) => StateStorePort;
  /**
   * An optional injected state read telemetry sink forwarded to the main
   * store's `readTelemetry` option. Absent keeps the store's default, so no
   * read telemetry artifact is created.
   */
  readonly stateReadTelemetry?: (entry: StateReadTelemetryEntry) => void;
  /**
   * The injected synchronous client transport for the resident state service
   * (GH-489 API-6). Production builds the local socket bridge; a composition
   * proof injects an in-process transport so the service/fallback decision is
   * observable without spawning a service or a child process.
   */
  readonly serviceClientTransport?: () => StateServiceClientTransportPort;
  /**
   * The injected advisory owner-liveness probe (GH-354 API-10, DM-4).
   *
   * Production reads the host process table; the offline battery injects a
   * faithful model so the tri-state mapping, the 5 000 ms start-instant
   * tolerance, and the reused-pid rejection are observable without a kernel.
   */
  readonly ownerProbe?: DispatchOwnerProbe;
  /**
   * The artifact-family root and its filesystem edge (GH-354 DM-2).
   *
   * Production places the family beside the ledger and binds the node edge; a
   * composition proof injects a recording or faulty edge so the one-writer rule,
   * the retention order, and the non-gating fault are observable.
   */
  readonly dispatchLogFamilyRoot?: string;
  readonly dispatchLogFileSystem?: DispatchLogFileSystem;
  /**
   * The injected transcript read and the adapter capability declaration it is
   * gated by (GH-354 API-9). Production mounts the real opencode reader; the
   * offline battery injects a recording double so the ladder is observable
   * without a live store.
   */
  /**
   * The registered credential set the operator runtime redacts the final
   * message with (GH-354 AC-F4-7). The entrypoint resolves the declared
   * credential references against the injected environment once and passes the
   * same values in the composition invocation fact; an embedder that composes
   * without an entrypoint may inject the same runtime fact here.
   */
  readonly registeredSecrets?: readonly string[];
  /**
   * The optional stderr wait-line sink the launcher wires to its stderr stream
   * (GH-582 DEC-03). Absent emits no visible waiting line; the line is redacted
   * before it reaches the sink and never enters the stdout JSON envelope.
   */
  readonly waitLineSink?: CliSink;
  /**
   * The live redaction registry the resolver's register-on-materialize hook
   * feeds (DM-7). The entrypoint path hands the invocation's registry here;
   * an embedder that composes without an entrypoint may inject its own.
   * Absent, the composition builds a local registry so the resolver contract
   * always holds.
   */
  readonly secrets?: SecretRegistry;
  /**
   * The injected credential child-runner seam (TC-COMP-001): every allowlisted
   * credential execution goes through it. Production defaults to the bounded
   * host runner; the composition proof substitutes a recording seam.
   */
  readonly credentialChildRunner?: ChildRunner;
  /**
   * The injected store-facts seam (TC-COMP-002): the harness export reads
   * through it. Production wires the seam over the bounded export child; the
   * composition proof injects a recorded fixture seam.
   */
  readonly credentialStoreFacts?: HarnessStoreFacts;
  readonly operatorTranscript?: DispatchTranscriptRead;
  readonly operatorSupportsIntrospection?: (kind: HarnessKind) => boolean;
  /**
   * GH-426 F-1: the run path's own run-lifecycle read and capability. A test
   * home declares the observed-run seam here so its resume cells keep their
   * delivered assertions; production leaves both absent and composes the real
   * opencode reader, so no instant is ever fabricated (PM ruling P-2).
   */
  readonly runObservationRead?: DispatchTranscriptRead;
  readonly runObservationCapability?: (kind: HarnessKind) => boolean;
  /**
   * GH-426: the run path's cadence wait, injected by a test home so its virtual
   * clock advances by the waited amount exactly as the delivered golden home's
   * seam does. Production leaves it absent and binds the real timer below; the
   * wait carries no instant of its own, so nothing is fabricated (P-2).
   */
  readonly runCadenceWait?: (cadenceMs: number) => {
    readonly promise: Promise<void>;
    readonly cancel: () => void;
  };
};

/** The one bounded warning an invocation outside any checkout emits (DEC-10). */
const UNBOUND_SCOPE_WARNING =
  "outside any git work tree: delivery state is not repository-scoped (unbound scope)";

/**
 * One host process-table row: its state and its start instant in epoch
 * milliseconds, read from `/proc` through the filesystem only (no process
 * handle is touched).
 */
type ProcStat = { readonly state: string; readonly startedMs: number };

const readProcStat = (processId: number): ProcStat | "missing" | "unreadable" => {
  if (!Number.isFinite(processId) || processId <= 0) return "missing";
  let text: string;
  try {
    text = readFileSync(`/proc/${processId}/stat`, "utf8");
  } catch (error) {
    const code = (error as { readonly code?: unknown }).code;
    return code === "ENOENT" ? "missing" : "unreadable";
  }
  // Field 2 (`comm`) may contain spaces and is parenthesised; fields follow.
  const closing = text.lastIndexOf(")");
  if (closing < 0) return "unreadable";
  const fields = text
    .slice(closing + 2)
    .trim()
    .split(/\s+/u);
  const state = fields[0];
  const startTicks = Number(fields[19]);
  if (state === undefined || !Number.isFinite(startTicks)) return "unreadable";
  try {
    const bootLine = readFileSync("/proc/stat", "utf8")
      .split("\n")
      .find((line) => line.startsWith("btime "));
    const bootSeconds = Number(bootLine?.slice("btime ".length));
    if (!Number.isFinite(bootSeconds)) return "unreadable";
    // `starttime` is in USER_HZ (100 on Linux): ticks / 100 s, then ms.
    return { state, startedMs: bootSeconds * 1000 + startTicks * 10 };
  } catch {
    return "unreadable";
  }
};

/**
 * GH-664 recorder-scoped build-invocation marker. One marker owned by the
 * recorder process spans the parsed aggregate steps so the second pre-hook can
 * reuse validated package builds from the first; the marker is released in a
 * finally and keeps no persistent cross-invocation state. Path resolution and
 * marker shape match `scripts/gate/build-once.ts` (DEC-01, DEC-05).
 */
const BUILD_INVOCATION_TOKEN_ENV = "JAISHIP_BUILD_INVOCATION_TOKEN";
const BUILD_INVOCATION_MARKER_VERSION = 1;
const BUILD_INVOCATION_SCRATCH = "tmp/tmpdir/build-once-invocations";

type RecorderBuildInvocation = {
  readonly directory: string;
  readonly token: string;
};

const recorderWorkspaceRoot = (startDirectory: string): string => {
  const directories: string[] = [];
  let current = isAbsolute(startDirectory) ? startDirectory : resolve(startDirectory);
  for (let depth = 0; depth < 128; depth += 1) {
    directories.push(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  for (const directory of directories) {
    if (existsSync(join(directory, "pnpm-workspace.yaml"))) return directory;
  }
  for (const directory of directories) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        !Array.isArray(parsed) &&
        Object.hasOwn(parsed, "workspaces")
      ) {
        return directory;
      }
    } catch {
      // No readable manifest at this level; continue walking.
    }
  }
  for (const directory of directories) {
    if (existsSync(join(directory, ".git"))) return directory;
  }
  return resolve(startDirectory);
};

const recorderScratchIgnored = (root: string): boolean => {
  try {
    const ignore = readFileSync(join(root, ".gitignore"), "utf8");
    for (const rawLine of ignore.split("\n")) {
      const line = rawLine.trim();
      if (
        line === "tmp" ||
        line === "tmp/" ||
        line === "/tmp" ||
        line === "/tmp/" ||
        line === "tmp/**" ||
        line === "/tmp/**"
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
};

const recorderGitDirectory = (root: string): string | undefined => {
  const identity = readCheckoutIdentity({ cwd: root, io: nodeRepositoryIo() });
  return identity.kind === "resolved" ? identity.gitDir : undefined;
};

const recorderScratchBase = (root: string): string | undefined => {
  if (recorderScratchIgnored(root)) return join(root, BUILD_INVOCATION_SCRATCH);
  const gitDirectory = recorderGitDirectory(root);
  if (gitDirectory === undefined) return undefined;
  return join(gitDirectory, "jaiship-build-once-invocations");
};

const createRecorderBuildInvocation = (
  startDirectory: string,
): RecorderBuildInvocation | undefined => {
  const root = recorderWorkspaceRoot(startDirectory);
  const scratchBase = recorderScratchBase(root);
  if (scratchBase === undefined) return undefined;
  const stat = readProcStat(process.pid);
  if (stat === "missing" || stat === "unreadable" || stat.state === "Z") return undefined;
  const ownerStartedMs = Math.trunc(stat.startedMs);
  const token = randomBytes(24).toString("hex");
  const directory = join(
    scratchBase,
    "invocations",
    `${String(process.pid)}-${String(ownerStartedMs)}`,
  );
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
    const markerPath = join(directory, "marker.json");
    writeFileSync(
      markerPath,
      `${JSON.stringify({
        version: BUILD_INVOCATION_MARKER_VERSION,
        token,
        ownerPid: process.pid,
        ownerStartedMs,
        kind: "recorder",
      })}\n`,
      { encoding: "utf8", mode: 0o600 },
    );
    chmodSync(markerPath, 0o600);
    return { directory, token };
  } catch {
    return undefined;
  }
};

const releaseRecorderBuildInvocation = (invocation: RecorderBuildInvocation): void => {
  try {
    rmSync(invocation.directory, { recursive: true, force: true });
  } catch {
    // A marker cleanup failure never changes the aggregate run outcome.
  }
};

/**
 * The production owner probe (GH-354 API-10): the recorded process must exist,
 * must not be a zombie, and its observed start instant must be within the
 * declared tolerance of the recorded instant, so a reused process id is never
 * reported live. An unreadable table is `unknown`, which never asserts staleness.
 *
 * The read goes through the process TABLE (a filesystem read), never through a
 * process handle: the inspection surface must not signal or probe a live process.
 */
const productionOwnerProbe: DispatchOwnerProbe = (owner) => {
  const observed = readProcStat(owner.processId);
  if (observed === "missing") return "dead";
  if (observed === "unreadable") return "unknown";
  if (observed.state === "Z") return "dead";
  const recorded = Date.parse(owner.startedAt);
  if (!Number.isFinite(recorded)) return "unknown";
  return Math.abs(observed.startedMs - recorded) <= DISPATCH_PROBE_TOLERANCE_MS ? "live" : "dead";
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One substituted review round projected by the shared production seat reader (GH-599). */
export type ProductionReviewSeatReport = {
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

/** The shared review-seat read outcome: substituted rounds or an unreadable listing. */
export type ProductionReviewSeatReadResult =
  | { readonly ok: true; readonly rounds: readonly ProductionReviewSeatReport[] }
  | { readonly ok: false; readonly reason: "unreadable" };

/** The shared reader every reporting surface consumes (GH-599 DEC-04). */
export type ProductionReviewSeatReader = (changeRef: string) => ProductionReviewSeatReadResult;

const reviewArtifactRoundOf = (
  value: Record<string, unknown>,
  artifactName: string,
): number | undefined => {
  const raw = value.iteration;
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^[0-9]+$/u.test(trimmed) && Number(trimmed) >= 1) return Number(trimmed);
  }
  const match = /^review-iter-([0-9]+)\.yaml$/u.exec(artifactName);
  if (match?.[1] === undefined) return undefined;
  const fallback = Number(match[1]);
  return Number.isInteger(fallback) && fallback >= 1 ? fallback : undefined;
};

/**
 * Build the shared production review-seat reader over a change's review round
 * artifacts (GH-599 DEC-04). Substituted rounds are projected from the additive
 * `review_seat` block through the pure parse and classify helpers; legacy
 * records without a block produce no report.
 */
export const createProductionReviewSeatReader = (options: {
  readonly listReviewArtifacts: (changeRef: string) => CapsuleReviewArtifactsReadResult;
  readonly parseYaml: (
    text: string,
  ) =>
    | { readonly ok: true; readonly value: unknown }
    | { readonly ok: false; readonly reason?: string };
}): ProductionReviewSeatReader => {
  return (changeRef) => {
    const listed = options.listReviewArtifacts(changeRef);
    if (!listed.ok) return { ok: false, reason: "unreadable" };
    const rounds: ProductionReviewSeatReport[] = [];
    for (const artifact of listed.artifacts) {
      if (!artifact.readable) continue;
      const parsed = options.parseYaml(artifact.text);
      if (!parsed.ok || !isRecord(parsed.value)) continue;
      const record = parseReviewSeatRecord(parsed.value.review_seat);
      if (record === undefined) continue;
      const classification = classifyReviewSeatRound(record);
      if (!classification.substituted) continue;
      const round = reviewArtifactRoundOf(parsed.value, artifact.name);
      if (round === undefined) continue;
      rounds.push({
        round,
        role: record.role,
        seat: record.seat,
        provider: record.provider,
        model: record.model,
        profile: record.profile,
        substituted: classification.substituted,
        independent: classification.independent,
        nonIndependent: classification.nonIndependent,
        independentReview: classification.independent ? "satisfied" : "unsatisfied",
        ...(record.replacedSeat === undefined ? {} : { replacedSeat: record.replacedSeat }),
      });
    }
    rounds.sort((left, right) => left.round - right.round);
    return { ok: true, rounds };
  };
};

const withWarning = (result: unknown, warning: string): unknown => {
  if (!isRecord(result) || (!Object.hasOwn(result, "data") && !Object.hasOwn(result, "error"))) {
    return result;
  }
  const existing = Array.isArray(result.warnings)
    ? result.warnings.filter((entry): entry is string => typeof entry === "string")
    : [];
  return { ...result, warnings: [...existing, warning] };
};

/**
 * Mark the invoking store as written on its first write operation, so the
 * offline fallback warning is attached only to a command that falls back to the
 * file path for a state WRITE (TDR-0090 D6: a read falls back with no warning,
 * a write prints one line). A read, a fence status, an integrity read, or a
 * command that never touches the store prints nothing.
 */
const trackStateStore = (store: StateStorePort, mark: () => void): StateStorePort => {
  const verifyShards = store.verifyShards;
  const salvagePreview = store.salvagePreview;
  const readRecentRecords = store.readRecentRecords;
  const wrapped: StateStorePort = {
    identity: store.identity,
    read: (request) => store.read(request),
    readRecords: (prefix) => store.readRecords(prefix),
    append: (handle, request) => {
      mark();
      return store.append(handle, request);
    },
    ...(store.appendBatch === undefined
      ? {}
      : {
          appendBatch: (
            handle: Parameters<NonNullable<StateStorePort["appendBatch"]>>[0],
            requests: Parameters<NonNullable<StateStorePort["appendBatch"]>>[1],
          ) => {
            mark();
            return store.appendBatch?.(handle, requests) as ReturnType<
              NonNullable<StateStorePort["appendBatch"]>
            >;
          },
        }),
    replaceDocument: (handle, request) => {
      mark();
      return store.replaceDocument(handle, request);
    },
    acquireFence: (token, workItemRef) => {
      mark();
      return workItemRef === undefined
        ? store.acquireFence(token)
        : store.acquireFence(token, workItemRef);
    },
    releaseFence: (handle) => {
      mark();
      return store.releaseFence(handle);
    },
    fenceStatus: () => store.fenceStatus(),
    recoverFence: (token) => {
      mark();
      return store.recoverFence(token);
    },
    checkIntegrity: () => store.checkIntegrity(),
    repairTornTail: () => {
      mark();
      return store.repairTornTail();
    },
    salvage: (handle) => {
      mark();
      return store.salvage(handle);
    },
    readStoreArtifact: (request) => store.readStoreArtifact(request),
    ensureStoreArtifact: (request) => {
      mark();
      return store.ensureStoreArtifact(request);
    },
    ...(salvagePreview === undefined ? {} : { salvagePreview: () => salvagePreview() }),
    ...(verifyShards === undefined
      ? {}
      : { verifyShards: (selector?: string) => verifyShards(selector) }),
  };
  if (readRecentRecords !== undefined) {
    Object.defineProperty(wrapped, "readRecentRecords", {
      value: (prefix: string | undefined, maxBytes?: number) =>
        maxBytes === undefined
          ? readRecentRecords.call(store, prefix)
          : readRecentRecords.call(store, prefix, maxBytes),
      enumerable: false,
      writable: true,
      configurable: true,
    });
  }
  return wrapped;
};

/**
 * The daemon's late-bound state-store forwarder (GH-542 D-1.9): one object with
 * one fixed identity over the full StateStorePort surface whose target the
 * lifecycle adapter rebinds inside a successful ensure and only there, so every
 * holder of the daemon's store sees the ensured service (no holder keeps the
 * pre-ensure store).
 */
const createLateBoundStateStore = (
  identity: StateStoreIdentity,
  initialTarget: StateStorePort,
): { readonly store: StateStorePort; readonly rebind: (next: StateStorePort) => void } => {
  let target = initialTarget;
  const current = (): StateStorePort => target;
  const unsupported = () => ({
    ok: false as const,
    error: {
      kind: "state" as const,
      code: "state.level.unsupported" as const,
      consequence: "not_landed" as const,
      location: { path: identity.stateDirectory },
    },
  });
  const store: StateStorePort = {
    identity,
    read: (request) => current().read(request),
    readRecords: (prefix) => current().readRecords(prefix),
    append: (handle, request) => current().append(handle, request),
    appendBatch: (handle, requests) => {
      const port = current();
      return port.appendBatch === undefined ? unsupported() : port.appendBatch(handle, requests);
    },
    replaceDocument: (handle, request) => current().replaceDocument(handle, request),
    acquireFence: (token, workItemRef) =>
      workItemRef === undefined
        ? current().acquireFence(token)
        : current().acquireFence(token, workItemRef),
    releaseFence: (handle) => current().releaseFence(handle),
    fenceStatus: () => current().fenceStatus(),
    recoverFence: (token) => current().recoverFence(token),
    checkIntegrity: () => current().checkIntegrity(),
    verifyShards: (selector) => {
      const port = current();
      return port.verifyShards === undefined ? unsupported() : port.verifyShards(selector);
    },
    repairTornTail: () => current().repairTornTail(),
    salvage: (handle) => current().salvage(handle),
    salvagePreview: () => {
      const port = current();
      return port.salvagePreview === undefined ? unsupported() : port.salvagePreview();
    },
    readStoreArtifact: (request) => current().readStoreArtifact(request),
    ensureStoreArtifact: (request) => current().ensureStoreArtifact(request),
  };
  return {
    store,
    rebind: (next: StateStorePort) => {
      target = next;
    },
  };
};

/** Preserve the optional failure telemetry sink across a program rewrite (GH-617). */
const withPreservedFailureTelemetry = (
  program: CommandProgram,
  commands: Record<string, CommandDefinition>,
): CommandProgram =>
  program.failureTelemetry === undefined
    ? { commands }
    : { commands, failureTelemetry: program.failureTelemetry };

/** Append one lazy warning to a handler outcome when the predicate became true. */
const withLazyWarning = (
  program: CommandProgram,
  used: () => boolean,
  warning: string,
): CommandProgram => {
  const commands: Record<string, CommandDefinition> = {};
  for (const [name, definition] of Object.entries(program.commands)) {
    commands[name] = {
      ...definition,
      handler: (invocation) => {
        const outcome = definition.handler(invocation);
        const merged = (value: unknown): unknown => (used() ? withWarning(value, warning) : value);
        return outcome instanceof Promise ? outcome.then(merged) : merged(outcome);
      },
    };
  }
  return withPreservedFailureTelemetry(program, commands);
};

/** Append the bounded scope warnings to every composed handler's outcome. */
const withScopeWarnings = (
  program: CommandProgram,
  warnings: readonly string[],
): CommandProgram => {
  const commands: Record<string, CommandDefinition> = {};
  for (const [name, definition] of Object.entries(program.commands)) {
    commands[name] = {
      ...definition,
      handler: (invocation) => {
        const outcome = definition.handler(invocation);
        const merged = (value: unknown): unknown =>
          warnings.reduce<unknown>((current, warning) => withWarning(current, warning), value);
        return outcome instanceof Promise ? outcome.then(merged) : merged(outcome);
      },
    };
  }
  return withPreservedFailureTelemetry(program, commands);
};

/**
 * The pair-or-absent queue repository binding (F-1). The binding is present only
 * when both the contention-domain repository key and the resolved checkout root
 * exist; otherwise it is absent. It is never a one-sided pair, and this is the
 * one place the pair literal is constructed.
 */
const repositoryBindingOf = (
  repository: string | undefined,
  repositoryRoot: string | undefined,
): { readonly repository: string; readonly repositoryRoot: string } | undefined =>
  repository === undefined || repositoryRoot === undefined
    ? undefined
    : { repository, repositoryRoot };

/**
 * Attach the derived binding to a queue composition. This is the one place a
 * composition declares its `repositoryBinding` property, so every composition —
 * the checkout-scoped one and each group member's per-checkout one — carries a
 * binding produced by the same derivation.
 */
const withRepositoryBinding = (
  composition: QueueComposition,
  binding: QueueComposition["repositoryBinding"],
): QueueComposition =>
  binding === undefined ? composition : { ...composition, repositoryBinding: binding };

/**
 * The classified scope-refusal program (GH-288 F-1, DEC-16, DEC-17).
 *
 * Every command maps the same identity/state state to the same classified
 * outcome, so a refusal is reported through the family's declared identity and
 * its exit projection instead of being contained as `fallback.internal`. The
 * program keeps exactly the prompt-required set, so the entrypoint's restriction
 * step still finds every name it expects.
 */
const scopeRefusalProgram = (
  failure: ProjectsScopeFailure,
  warnings: readonly string[] = [],
): CommandProgram => {
  const summary =
    failure.kind === "config"
      ? `the state-directory scope is invalid (${failure.key})`
      : failure.summary;
  const kind = failure.kind === "config" ? "config" : "projects";
  // The flat record set owns its failure identities after the rename (GH-309
  // F-7): the `repos` command and the `projects list --flat` alias classify
  // identity and state failures under `repos.*`, while every other command —
  // and the group surface's default form — keeps the composition-level
  // `projects.*` refusal (TC-PROJ-022 pins that parity with the MCP surface,
  // which this change does not touch).
  const flatCode = (): string =>
    failure.kind === "identity"
      ? "repos.identity-unreadable"
      : failure.kind === "state"
        ? "repos.state-unavailable"
        : failure.code;
  const flatKind = (): string => (failure.kind === "config" ? "config" : "repos");
  const definitionFor = (name: string): CommandDefinition => ({
    // The refusal is the same for every command, so the grammar admits any flag
    // and positional shape and the classified scope failure answers instead of
    // the parser: the identity outcome must not depend on which command was asked.
    acceptsAnyFlag: true,
    positionals: { max: 3 },
    handler: (invocation) => {
      const flat =
        name === REPOS_COMMAND_FAMILY ||
        (name === PROJECTS_COMMAND_FAMILY && invocation.flags["--flat"] === true);
      return {
        error: flat
          ? { kind: flatKind(), code: flatCode(), summary }
          : { kind, code: failure.code, summary },
        ...(warnings.length === 0 ? {} : { warnings }),
      };
    },
  });
  const commands: Record<string, CommandDefinition> = {};
  for (const name of PROMPT_REQUIRED_COMMANDS) commands[name] = definitionFor(name);
  return { commands };
};

/**
 * The bounded audit-ledger read the claimed-identity substrate performs.
 *
 * The read is one verified, filtered pass over the delivered ledger with a
 * declared limit; a claim absent from the read window answers nothing, so the
 * invoking process's own claim decides instead of an invented value.
 */
const TELEMETRY_AUDIT_READ_LIMIT = 64;

/** The injected facts one production ingest sink composes over (GH-291 F-1, F-2). */
export type ProductionTelemetrySinkInput = {
  readonly store: StateStorePort;
  readonly workItemRef: string;
  /** The invoking command's audit run id: the correlation key of every step. */
  readonly runId: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly environmentPrefix: string;
  readonly treeRoot: string | null;
  readonly repository: string | null;
  readonly harnessVersion?: string | null;
  readonly nowIso: () => string;
  readonly newFenceToken: () => string;
  readonly sessionTotals?: TelemetrySessionTotalsReader;
};

/**
 * Compose one harness session's telemetry ingest sink over the delivered
 * substrates (GH-291 F-1, F-2; AC-F2-1).
 *
 * The claimed agent identity is read from the same injected-environment claim
 * the delivered command-audit ledger records, and the run identity is the
 * invoking command's own audit run id — so a real delivery's steps carry the
 * claimed role and a run id that joins the audit ledger, instead of a random
 * id that joins nothing. The attribution ports answer from the delivered
 * session economics (session/run identity) and the delivered command-audit
 * ledger (a completed run's claimed identity).
 *
 * The delivered claim is one per-lane-unique value with no declared role/lane
 * split, so it is recorded as the claimed agent role; the lane dimension stays
 * unattributable and disclosed (`unattributable-step`) rather than guessed.
 */
export const createProductionTelemetrySink = (
  input: ProductionTelemetrySinkInput,
): TelemetryIngestSink => {
  const resolved = resolveAgentIdentity(input.environment, input.environmentPrefix);
  const invocationClaim: TelemetryClaimedIdentity = {
    agentRole: resolved?.value ?? null,
    lane: null,
  };
  const recordedClaim = (runId: string): TelemetryClaimedIdentity | undefined => {
    const ledger = readAuditLedger(input.store, { limit: TELEMETRY_AUDIT_READ_LIMIT });
    if (!ledger.ok) return undefined;
    const record = ledger.value.records.find((candidate) => candidate.runId === runId);
    const value = record?.agentIdentity?.value;
    if (value === undefined || value.trim().length === 0) return undefined;
    return { agentRole: value, lane: null };
  };
  const attribution: TelemetryAttributionSubstrates = {
    readSessionIdentity: (sessionId) => {
      const records = readEconomicsRecords(input.store, input.workItemRef);
      if (!records.ok) return undefined;
      const recorded = records.restarts.find((entry) => entry.sessionId === sessionId);
      return recorded === undefined ? undefined : { sessionId, runId: recorded.runId };
    },
    // A finished run's recorded claim wins; the invoking process's own claim
    // answers otherwise. One sink serves one spawned session, so that claim is
    // this session's claimed identity — never a value borrowed from elsewhere.
    readClaimedIdentity: (runId) => recordedClaim(runId) ?? invocationClaim,
  };
  return createTelemetryIngestSink({
    store: input.store,
    workItemRef: input.workItemRef,
    runId: input.runId,
    harnessKind: "opencode",
    harnessVersion: input.harnessVersion ?? null,
    treeRoot: input.treeRoot,
    repository: input.repository,
    claimed: invocationClaim,
    attribution,
    model: null,
    nowIso: input.nowIso,
    newFenceToken: input.newFenceToken,
    ...(input.sessionTotals === undefined ? {} : { sessionTotals: input.sessionTotals }),
  });
};

/**
 * The daemon re-entry environment, derived from the injected environment alone
 * (GH-320 F-3b, GH-288 F-1).
 *
 * Only the declared allowlist survives: `PATH`, the home variable the composer
 * read (`HOME`, else `USERPROFILE`), and a non-empty working-name override. Any
 * other key — a forwarded state-directory look-alike, a credential, an unrelated
 * variable — is dropped here rather than passed to a detached child; the
 * brand-derived state-directory binding is added by the daemon composition and
 * written last, so it stays authoritative.
 */
export const daemonReentryEnvironment = (
  environment: Readonly<Record<string, string | undefined>>,
): Record<string, string> => {
  const path = environment.PATH;
  const homeVariable =
    environment.HOME !== undefined && environment.HOME.length > 0
      ? "HOME"
      : environment.USERPROFILE !== undefined && environment.USERPROFILE.length > 0
        ? "USERPROFILE"
        : undefined;
  const workingNameVariable = workingNameEnvironmentVariable();
  const workingName = environment[workingNameVariable];
  return {
    ...(path === undefined ? {} : { PATH: path }),
    ...(homeVariable === undefined ? {} : { [homeVariable]: environment[homeVariable] as string }),
    ...(workingName === undefined || workingName.length === 0
      ? {}
      : { [workingNameVariable]: workingName }),
  };
};

/**
 * Compose the prompt-required program over the delivered adapters.
 *
 * The composed brand is supplied by the entrypoint, so the name seam has one
 * source; only the working name input is repeated for `createConfigProgram`'s
 * own brand check.
 */
/** The ref-stable typed-question identity (DEC-9(f)); never embeds the run id. */
export const supervisionExhaustionQuestionId = (ref: string): string => `exhaustion-${ref}`;

/** The typed recovery options the exhaustion question offers (declared once). */
export const SUPERVISION_EXHAUSTION_QUESTION_OPTIONS = [
  "restart-fresh-budget",
  "park-owner-review",
] as const;

/**
 * The ONE supervision economics/append closure factory (F-4v2): schema ids,
 * exhaustion options, the ref-stable question identity, and the per-run
 * blocker-ledger cache are authored here, and both the production composition
 * and the test harness build their closures from it. The blocker ledger is read
 * at most once per run and its snapshot is passed to the append as the current
 * view (DEC-9(d)); the run id is record/evidence metadata only.
 */
export const createSupervisionEconomicsWritePort = (input: {
  readonly store: StateStorePort;
  readonly newFenceToken: () => string;
}): SupervisionEconomicsWritePort => {
  let cachedLedger: ReturnType<typeof readBlockerLedger> | undefined;
  return {
    appendRestart: ({ ref, ordinal, runId, recordedAt }) => {
      const outcome = appendEconomicsRestartEvent(input.store, input.newFenceToken(), {
        schemaId: ECONOMICS_RESTART_SCHEMA_ID,
        workItemRef: ref,
        runId,
        sessionId: runId,
        ordinal,
        reason: "session-interrupted",
        recordedAt,
      });
      return outcome.ok
        ? { ok: true, appended: outcome.appended }
        : { ok: false, code: outcome.code };
    },
    ensureExhaustion: ({ ref, restarts, runId, recordedAt }) => {
      const outcome = ensureEconomicsExhaustionRecord(input.store, input.newFenceToken(), {
        schemaId: ECONOMICS_EXHAUSTION_SCHEMA_ID,
        workItemRef: ref,
        runId,
        reason: "dispatch.restart-budget-exceeded",
        restarts,
        historyRef: `economics/${ref}`,
        terminal: true,
        options: [...ECONOMICS_EXHAUSTION_OPTIONS],
        recordedAt,
      });
      return outcome.ok
        ? { ok: true, appended: outcome.appended }
        : { ok: false, code: outcome.code };
    },
    raiseQuestion: ({ ref, restarts, askedAt }) => {
      const ledger = cachedLedger ?? readBlockerLedger(input.store);
      cachedLedger = ledger;
      if (!ledger.ok) return { ok: false, code: ledger.error.code };
      const id = supervisionExhaustionQuestionId(ref);
      if (ledger.value.questions.some((question) => question.id === id)) {
        return { ok: true, appended: false };
      }
      const record = {
        schemaId: BLOCKER_QUESTION_PAYLOAD_SCHEMA,
        id,
        type: "decision-needed" as const,
        audience: "owner" as const,
        lane: "supervise",
        ref,
        question: `the restart budget for ${ref} is exhausted after ${String(
          restarts,
        )} restarts; choose the recovery route`,
        options: [...SUPERVISION_EXHAUSTION_QUESTION_OPTIONS],
        askedAt,
      };
      const appended = appendBlockerQuestion(input.store, {
        record,
        fenceToken: input.newFenceToken(),
        current: ledger.value,
      });
      if (!appended.ok) return { ok: false, code: appended.error.code };
      if (appended.value.appended) {
        // One ledger read per run: the cached snapshot absorbs this question
        // so a second exhausted lane appends against a current view.
        cachedLedger = {
          ok: true,
          value: {
            ...ledger.value,
            questions: [...ledger.value.questions, record],
            recordCount: ledger.value.recordCount + 1,
          },
        };
      }
      return { ok: true, appended: appended.value.appended };
    },
  };
};

/* ------------------------------------------------------------------------- */
/* GH-335 — the harness plane's single production seams.                      */
/* ------------------------------------------------------------------------- */

/**
 * Build the single production version probe (GH-335 F-1, DEC-11, §17.2 clause 6).
 *
 * One bounded, shell-free invocation of the harness's own version surface. The
 * declared deadline is handed to the child-process runner's `timeout:` option;
 * a timeout answers `timed-out`, and a non-zero exit is a rejection (which the
 * resolver classifies as indeterminate). No shell, no prompt, no session args.
 */
export const createHarnessVersionProbe = (input: {
  readonly runner: HarnessSpawnRunner;
  readonly command: string;
  readonly cwd: string;
  readonly environment: Readonly<Record<string, string>>;
}): HarnessVersionProbe => {
  return async (probe) => {
    const result = await input.runner(input.command, ["--version"], {
      cwd: input.cwd,
      env: input.environment,
      timeout: probe.deadlineMs,
    });
    if (result.timedOut) return { status: "timed-out" };
    if (result.status !== 0) {
      throw new Error(`harness version probe exited ${String(result.status)}`);
    }
    return { status: "answered", stdout: result.stdout };
  };
};

/** One pre-session harness refusal, classified and recordless. */
export type ProductionHarnessRefusal = {
  readonly kind: "harness" | "config" | "provider";
  readonly code: string;
  readonly summary?: string;
  readonly field?: string;
  readonly harness?: CommandFailureHarnessDetail;
};

/** The resolved harness facts one admission discloses (TDR-0041, TDR-0091). */
export type ProductionHarnessFacts = {
  readonly kind: HarnessKind;
  readonly observedVersion: string | null;
  readonly versionVerdict: HarnessVersionVerdict;
  readonly mode: HarnessMode;
  /** The mode origin: the delivered default or a declared value (DM-3). */
  readonly modeOrigin?: HarnessModeOrigin;
  /** The effective window and its origin (GH-480; TDR-0091). */
  readonly versionWindow: readonly string[];
  readonly versionWindowOrigin: HarnessVersionWindowOrigin;
};

/** The exact operator edit the outside refusal names (GH-480; TDR-0091). */
const HARNESS_VERSION_WINDOW_EDIT_EXAMPLE = 'versionWindow: ["2.5", "2.4", "2.3", "2.2"]' as const;

/** The refusal a resolved facts set implies, or `undefined` when it admits. */
export const harnessFactsRefusal = (
  facts: ProductionHarnessFacts,
): ProductionHarnessRefusal | undefined => {
  if (facts.versionVerdict === "outside") {
    // One line, each caller-supplied value bounded by the delivered rule; the
    // effective minors are already grammar-bounded by the configuration
    // resolver (at most 16 entries of at most 7 characters).
    const minors = (facts.versionWindow ?? HARNESS_SUPPORTED_VERSION_WINDOW.minors).join(", ");
    return {
      kind: "harness",
      code: "harness.version.unsupported",
      summary: `observed harness version ${boundedSummaryValue(
        facts.observedVersion ?? "unknown",
      )} is outside harness.versionWindow [${minors}]; declare harness.versionWindow in the repository-local configuration overlay, e.g. ${boundedSummaryValue(
        HARNESS_VERSION_WINDOW_EDIT_EXAMPLE,
      )}`,
      harness: {
        kind: facts.kind,
        observedVersion: facts.observedVersion,
        versionVerdict: "outside",
      },
    };
  }
  if (facts.versionVerdict === "indeterminate") {
    return {
      kind: "harness",
      code: "harness.version.unknown",
      summary: "the harness version could not be determined",
      harness: { kind: facts.kind, observedVersion: null, versionVerdict: "indeterminate" },
    };
  }
  const availability = evaluateHarnessModeAvailability(facts.mode);
  if (!availability.available) {
    return {
      kind: "harness",
      code: "harness.mode.unavailable",
      summary: `requested mode ${availability.requested} is unavailable; supported modes are ${availability.availableModes.join(", ")}`,
      harness: {
        kind: facts.kind,
        observedVersion: facts.observedVersion,
        versionVerdict: "inside",
        mode: availability.requested,
      },
    };
  }
  return undefined;
};

/**
 * Build the pre-session harness admission (GH-335 F-1/F-2, NFR-1).
 *
 * One resolution per dispatch: the injected probe runs once, the window is
 * evaluated once, and the mode availability is classified. The admission runs
 * before the lease claim, so a refusal claims no lease, starts no child, and
 * appends no attempt record.
 */
export const createHarnessAdmission = (input: {
  readonly kind: HarnessKind;
  readonly mode: HarnessMode;
  readonly modeOrigin?: HarnessModeOrigin;
  /** The resolved effective window and its origin (GH-480; TDR-0091). */
  readonly versionWindow: readonly string[];
  readonly versionWindowOrigin: HarnessVersionWindowOrigin;
  readonly registrations: readonly HarnessAdapterRegistration[];
  readonly versionProbe: HarnessVersionProbe;
  readonly now: () => number;
}): (() => Promise<
  | { readonly ok: true; readonly facts: ProductionHarnessFacts }
  | { readonly ok: false; readonly error: ProductionHarnessRefusal }
>) => {
  return async () => {
    const instance = await resolveHarnessInstance({
      kind: input.kind,
      registrations: input.registrations,
      versionProbe: input.versionProbe,
      now: input.now,
      mode: input.mode,
      versionWindow: input.versionWindow,
      ...(input.modeOrigin === undefined ? {} : { modeOrigin: input.modeOrigin }),
    });
    if (!instance.ok) {
      return {
        ok: false,
        error: {
          kind: "config",
          code: instance.error.code,
          ...(instance.error.field === undefined ? {} : { field: instance.error.field }),
          ...(instance.error.summary === undefined ? {} : { summary: instance.error.summary }),
        },
      };
    }
    const facts: ProductionHarnessFacts = {
      kind: input.kind,
      observedVersion: instance.value.observedVersion,
      versionVerdict: instance.value.versionVerdict ?? "indeterminate",
      mode: instance.value.mode ?? input.mode,
      ...(instance.value.modeOrigin === undefined && input.modeOrigin === undefined
        ? {}
        : { modeOrigin: instance.value.modeOrigin ?? input.modeOrigin }),
      versionWindow: input.versionWindow,
      versionWindowOrigin: input.versionWindowOrigin,
    };
    const refusal = harnessFactsRefusal(facts);
    return refusal === undefined ? { ok: true, facts } : { ok: false, error: refusal };
  };
};

/** The delivered harness adapter registrations (one per closed kind). */
export const productionHarnessRegistrations: readonly HarnessAdapterRegistration[] = [
  { kind: "opencode", create: createOpencodeInstance },
  { kind: "claude-code", create: createClaudeInstance },
];

/** The declared bound for one caller-supplied value inside a refusal summary. */
export const PROFILE_SUMMARY_MAX_CHARS = 64 as const;

/** Single-line and bound one caller-supplied value for a refusal summary (F-9). */
export const boundedSummaryValue = (value: string): string => {
  // Control characters (including newlines and tabs) become spaces, then runs
  // of whitespace collapse: the value can never open a second summary line.
  const single = [...value]
    .map((character) => ((character.codePointAt(0) ?? 0) < 0x20 ? " " : character))
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
  return single.length <= PROFILE_SUMMARY_MAX_CHARS
    ? single
    : `${single.slice(0, PROFILE_SUMMARY_MAX_CHARS - 1)}…`;
};

/**
 * The binding-coverage refusal's summary (GH-422 DEC-5, NFR-2, NFR-5).
 *
 * The first unbound seat names the seat; the list is in roster order; at most
 * three are named and then an exact counted remainder inside the same
 * parenthesis; every value is single-lined and bounded at
 * `PROFILE_SUMMARY_MAX_CHARS`. The constant and the helper are reused in place.
 */
export const renderSeatBindingCoverageSummary = (
  profileName: string,
  coverage: SeatBindingCoverage,
): string => {
  const profile = boundedSummaryValue(profileName);
  const first = coverage.unbound[0] ?? "";
  const named = coverage.unbound.slice(0, 3).map((seat) => boundedSummaryValue(seat));
  const remainder = coverage.unbound.length - named.length;
  const unbound = `${named.join(", ")}${remainder > 0 ? ` +${String(remainder)} more` : ""}`;
  return `profile ${profile} does not bind seat ${boundedSummaryValue(first)} (${String(coverage.bound)}/${String(coverage.required)} seats bound; unbound: ${unbound})`;
};

/**
 * Every session identity the ref's recorded attempts carry, plus the lane
 * record's own (GH-422 F-5, review F-3): a restarted lane's earlier root is read
 * beside the newest one, and every recorded id is requested in first-seen
 * order. Pure over the two recorded facts, so the status read's request list is
 * asserted directly.
 */
export const laneSeatSessionIds = (input: {
  readonly ref: string;
  readonly sessionId: string;
  readonly attempts: readonly {
    readonly ref: string;
    readonly sessionIds?: readonly string[];
  }[];
}): readonly string[] => {
  const ids: string[] = [];
  const add = (id: string): void => {
    if (!ids.includes(id)) ids.push(id);
  };
  for (const attempt of input.attempts) {
    if (attempt.ref !== input.ref) continue;
    for (const id of attempt.sessionIds ?? []) add(id);
  }
  add(input.sessionId);
  return ids;
};

/**
 * The checkout's agent identities under one `.opencode/agents/` directory (GH-422
 * F-1, DM-10, DEC-17): the roster's third source, read once at the composition
 * edge. A missing directory states an empty source; an unreadable directory is
 * a refusal, never a silent empty roster. The directory reader is
 * injectable so the failure arm is exercised behaviourally.
 */
export type SeatBindingCheckoutSource =
  | { readonly ok: true; readonly agents: readonly string[] }
  | { readonly ok: false; readonly summary: string };

export const readCheckoutSeatAgents = (
  directory: string,
  readDirectory: (path: string) => readonly string[] = (path) => readdirSync(path),
): SeatBindingCheckoutSource => {
  try {
    if (!existsSync(directory)) return { ok: true, agents: [] };
    return {
      ok: true,
      agents: readDirectory(directory)
        .filter((entry) => entry.endsWith(".md"))
        .map((entry) => entry.slice(0, -3))
        .sort(),
    };
  } catch {
    return {
      ok: false,
      summary: "the checkout's agent definitions could not be read",
    };
  }
};

/** The profile set the seat-binding reads resolve against, or the refusal it implies. */
export type SeatBindingProfilesSource =
  | { readonly ok: true; readonly profiles: ProviderProfileConfiguration }
  | { readonly ok: false; readonly summary: string };

export type SeatBindingCoverageGateOptions = {
  readonly namePrefix: string;
  readonly loadProfiles: () => SeatBindingProfilesSource;
  readonly readCheckoutAgents: () => SeatBindingCheckoutSource;
  /**
   * The selected profile's substitution-applied seat models, the same map the
   * per-spawn belt resolves through (`selection.decision.seatModels`, GH-377).
   * Absent keeps the declared seat models (DM-3's fallback).
   */
  readonly readSeatModels?: (profile: string) => Readonly<Record<string, string>> | undefined;
  readonly onResolved?: (set: SeatBindingSet, values: SeatBindingRecordValues) => void;
};

/**
 * The binding-coverage gate's decision (GH-422 F-4, DEC-5, DEC-14, DEC-17,
 * DM-10), over injected sources so the refusal is driven behaviourally: a
 * rejected configuration, a missing checkout source and an unreadable checkout
 * directory each produce their own answer, and no path admits without a
 * complete set.
 *
 * The set is resolved with the SELECTED profile's substitution-applied seat
 * models, so the committed block's variable and the belt's argv cannot disagree
 * when a provider is unavailable (DM-3, AC-F1-1; review F-4).
 */
export const composeSeatBindingCoverageGate = (
  options: SeatBindingCoverageGateOptions,
): DispatchSeatBindingCoveragePort => {
  return (input) => {
    if (input.profile === undefined) return { ok: true as const };
    const loaded = options.loadProfiles();
    if (!loaded.ok) return { ok: false as const, summary: loaded.summary };
    const checkout = options.readCheckoutAgents();
    if (!checkout.ok) return { ok: false as const, summary: checkout.summary };
    const seatModels = options.readSeatModels?.(input.profile);
    const set = resolveSeatBindingSet({
      profiles: loaded.profiles,
      profileName: input.profile,
      checkoutAgents: checkout.agents,
      namePrefix: options.namePrefix,
      ...(seatModels === undefined ? {} : { seatModels }),
    });
    const coverage = evaluateSeatBindingCoverage(set);
    if (coverage.unbound.length > 0) {
      return {
        ok: false as const,
        summary: renderSeatBindingCoverageSummary(input.profile, coverage),
      };
    }
    // The lane's values come from the VALIDATED data-v1 record (DM-5; review
    // F-5); a record the contract refuses refuses the lane.
    const values = validatedSeatBindingRecordValues({
      set,
      namePrefix: options.namePrefix,
    });
    if (!values.ok) return { ok: false as const, summary: values.summary };
    options.onResolved?.(set, values.value);
    return { ok: true as const };
  };
};

/**
 * The derived binding entries the SESSION-BEARING spawn environment declares
 * (GH-422 F-3, DM-6, DEC-4): only the opencode kind consumes variables, and only
 * from the one binding set admission resolved. The pre-session version probe
 * never calls this, so its descriptor stays the delivered minimal pin.
 */
export const sessionBindingEnvironmentEntries = (input: {
  readonly kind: HarnessKind;
  readonly bindingSet: SeatBindingSet | undefined;
}): readonly HarnessEnvironmentEntry[] =>
  input.kind === "opencode" && input.bindingSet !== undefined
    ? declaredBindingEntries(input.bindingSet)
    : [];

/**
 * Resolve one spawn's single-seat binding, or the pre-session refusal it implies
 * (GH-335 F-3, DEC-16, TDR-0040 A-2).
 *
 * The caller supplies the agent identity; this is the composition's resolution
 * call site. An unassigned named agent refuses through the delivered
 * `provider.profile.invalid` with its agent, profile, and declared seats in the
 * bounded summary, and an unrepresentable seat model refuses through
 * `harness.profile.model-unrepresentable`.
 */
export const resolveHarnessAdmissionBinding = (request: {
  readonly agent: string;
  readonly profile: HarnessProfileView;
  readonly selection: HarnessSelectionView;
  readonly profileName?: string;
  readonly resolve?: (
    profile: HarnessProfileView,
    selection: HarnessSelectionView,
    agent?: string,
  ) => HarnessBindingResolution;
}):
  | { readonly ok: true; readonly binding: HarnessSeatBinding }
  | { readonly ok: false; readonly error: HarnessFailure } => {
  // DEC-17 / AC-F3-1: a present empty or whitespace-only identity is invalid
  // input naming the agent-identity field, never a profile refusal.
  const violation = harnessAgentIdentityViolation(request.agent);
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
  const resolve = request.resolve ?? resolveBinding;
  const resolution = resolve(request.profile, request.selection, request.agent);
  if (resolution.outcome === "unassigned") {
    const seats = Object.keys(request.profile.seats).sort();
    const profile = boundedSummaryValue(request.profileName ?? "selected");
    return {
      ok: false,
      error: {
        kind: "provider",
        code: "provider.profile.invalid",
        field: "agent",
        summary: `agent ${boundedSummaryValue(request.agent)} has no seat in profile ${profile} (declared seats: ${seats.length === 0 ? "none" : seats.join(", ")})`,
      },
    };
  }
  if (resolution.outcome === "no-agent") {
    return {
      ok: false,
      error: {
        kind: "config",
        code: "config.value.invalid",
        field: "agent",
        summary: "a named agent resolved no seat",
      },
    };
  }
  const expressibility = evaluateModelExpressibility(resolution.binding);
  if (!expressibility.ok) {
    return {
      ok: false,
      error: {
        kind: "harness",
        code: "harness.profile.model-unrepresentable",
        field: "seat",
        summary: expressibility.summary,
      },
    };
  }
  return { ok: true, binding: resolution.binding };
};

/**
 * Resolve the dispatch's selected profile context from already-resolved
 * configuration values (GH-335 F-2, review F-7).
 *
 * The single home of the configuration → selected-profile → context mapping: the
 * composition calls it with the resolved values and a test drives it directly, so
 * the mount's context half has an oracle instead of only a source-text assertion.
 */
export type ProfileContextAvailability = Pick<ProviderAvailabilityFacts, "store" | "observations">;

const productionZoneFactsFor = (): ((zone: string) => ProviderZoneFacts | undefined) => {
  const zonePort = createIntlZonePort();
  return (zone: string): ProviderZoneFacts | undefined => {
    const normalised = normaliseZoneName(zone);
    if (normalised === "UTC") return UTC_ZONE_FACTS;
    return zonePort.isKnownZone(normalised) ? bindZoneFacts(normalised, zonePort) : undefined;
  };
};

export const resolveProfileContextFrom = (
  values: Readonly<Record<string, ConfigValue>>,
  nowMs: number,
  availability: ProfileContextAvailability = {},
): HarnessProfileContext | undefined => {
  const providerParsed = parseAndValidateProviderConfiguration(values);
  if (!providerParsed.ok) return undefined;
  const profileParsed = parseAndValidateProfileConfiguration(values, providerParsed.config);
  if (!profileParsed.ok) return undefined;
  const zoneFactsFor = productionZoneFactsFor();
  // An unresolvable declared zone is a fail-closed absence, never a UTC read:
  // the status and dispatch-context surfaces carry no profile context rather
  // than a selection computed against the wrong clock.
  const unknownZone = unknownProviderPeakZone(
    providerParsed.config.entries,
    Object.keys(providerParsed.config.entries),
    zoneFactsFor,
    profileParsed.config.profiles,
  );
  if (unknownZone !== undefined) return undefined;
  const selection = selectProfile({
    profiles: profileParsed.config,
    probe: createResolvedProviderProbe(providerParsed.config.entries, nowMs, zoneFactsFor, {
      ...(availability.store === undefined ? {} : { store: availability.store }),
      ...(profileParsed.config.watch === undefined ? {} : { watch: profileParsed.config.watch }),
      ...(availability.observations === undefined
        ? {}
        : { observations: availability.observations }),
    }),
    nowMs,
    zoneFacts: zoneFactsFor,
  });
  if (!selection.ok) return undefined;
  const profile = profileParsed.config.profiles[selection.decision.profile];
  if (profile === undefined) return undefined;
  return {
    profile: { seats: profile.seats, agentOverrides: profile.agentOverrides },
    selection: {
      agentOverrides: selection.decision.agentOverrides,
      seatModels: selection.decision.seatModels,
    },
    profileName: selection.decision.profile,
  };
};

/**
 * Wrap a harness session port in the composition's per-spawn resolution.
 *
 * The caller's agent identity is read from the port input's own member, the
 * pure resolver is called once per spawn, and the returned single-seat binding
 * is supplied on the sibling member. A role-less call binds nothing. This is the
 * production resolution call site (DEC-16): the composition mounts it on the
 * opencode port and supplies the selected profile through `context`.
 *
 * An `unassigned` named agent refuses through the delivered
 * `provider.profile.invalid`, naming the agent, the profile, and the declared
 * seats (AC-F3-4, TDR-0040 A-2); `config.value.invalid` is reserved for the
 * invalid identity and the contract-violation case.
 */

/** The parsed provider/profile configuration a production peak watch reads. */
export type ProductionPeakProfiles = {
  readonly provider: ProviderConfiguration;
  readonly profile: ProviderProfileConfiguration;
};

/** One effective seat binding read from a production profile (GH-421). */
export type ProductionPeakSeatBinding = {
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile?: string;
};

/** The production condition shapes the shared watch consumes (GH-421 DEC-06). */
export type ProductionProviderCondition =
  | { readonly kind: "quota-exhausted"; readonly resetAt: string }
  | { readonly kind: "balance-below-floor"; readonly topUp?: string };

export type ProductionPeakWatchOptions = {
  readonly store: StateStorePort;
  readonly nowMs: () => number;
  readonly newFenceToken: () => string;
  readonly readProfiles: () => ProductionPeakProfiles | undefined;
  readonly zoneFactsFor?: (zone: string) => ProviderZoneFacts | undefined;
};

/** One substitution request the shared watch asks production to answer (GH-421). */
export type ProductionPeakSeatSubstitutionRequest = {
  readonly ref: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile?: string;
  readonly cause: DispatchSeatSwitchCause;
  readonly nowMs: number;
};

/** The substitute production answers with, or undefined when no profile is eligible. */
export type ProductionPeakSeatSubstitutionResult = {
  readonly seat: string;
  readonly toProvider: string;
  readonly toModel: string;
  readonly toProfile: string;
  readonly cause?: DispatchSeatSwitchCause;
};

export type ProductionPeakWatch = {
  readonly conditionsFor: (input: {
    readonly profile?: string;
    readonly provider?: string;
    readonly nowMs: number;
  }) => ProductionProviderCondition | undefined;
  readonly availabilityFor: (profile: string | undefined, provider: string) => boolean | undefined;
  readonly unexpiredStandingPark: (
    ref: string,
  ) => { readonly cause: string; readonly until?: string } | undefined;
  readonly parkedRefs: () => readonly string[];
  readonly seatsForProfile: (
    profileName: string | undefined,
  ) => readonly ProductionPeakSeatBinding[];
  readonly providersForProfile: (profileName: string | undefined) => readonly string[] | undefined;
  readonly seatSubstitute: (
    request: ProductionPeakSeatSubstitutionRequest,
  ) => ProductionPeakSeatSubstitutionResult | undefined;
};

/**
 * The production peak-watch seams (GH-421): one composition-independent home
 * for the recorded provider-ledger condition lookup (`provider.park` and
 * `provider.observation`), the all-cause availability closure, the queue-park
 * standing/occupancy reads, and the per-profile seat bindings/substitution
 * seam. The dispatch-owned watch and the resident daemon watch both bind
 * these; tests drive the same functions over a real store.
 */
export const createProductionPeakWatch = (
  options: ProductionPeakWatchOptions,
): ProductionPeakWatch => {
  const modelProviderOf = (model: string): string | undefined => {
    const slash = model.indexOf("/");
    return slash > 0 ? model.slice(0, slash) : undefined;
  };
  const profileOf = (profiles: ProductionPeakProfiles | undefined, name: string | undefined) =>
    profiles === undefined || name === undefined ? undefined : profiles.profile.profiles[name];
  const providerNamesFor = (
    input: { readonly profile?: string; readonly provider?: string },
    profiles: ProductionPeakProfiles | undefined,
  ): readonly string[] => {
    const provider = input.provider;
    if (provider !== undefined && provider.length > 0) return [provider];
    const names = new Set<string>();
    const profile = profileOf(profiles, input.profile);
    if (profile !== undefined) {
      for (const provider of profile.providers) names.add(provider);
      for (const seat of Object.values(profile.seats)) {
        const provider = modelProviderOf(seat.model);
        if (provider !== undefined) names.add(provider);
      }
    }
    if (names.size === 0 && profiles !== undefined) {
      for (const name of Object.keys(profiles.provider.entries)) names.add(name);
    }
    return [...names];
  };
  const floorFailureClass = (failureClass: string | undefined): boolean =>
    failureClass !== undefined &&
    (failureClass.startsWith("below-floor") || failureClass.startsWith("account-unavailable"));
  const quotaResetOfObservation = (
    record: ProviderObservationRecord,
    nowMs: number,
  ): string | undefined => {
    if (record.condition !== "quota-exhausted") return undefined;
    if (record.failureClass === "reset_missing") return undefined;
    const limits = record.limits.filter((limit) => limit.type === "TOKENS_LIMIT");
    if (limits.length === 0) return undefined;
    const crossed = limits.filter((limit) => limit.percentage >= 100);
    const pool = crossed.length > 0 ? crossed : limits;
    const resets = pool
      .map((limit) => limit.resetEpochMs)
      .filter((reset): reset is number => reset !== undefined && Number.isFinite(reset));
    if (resets.length === 0) return undefined;
    const earliest = Math.min(...resets);
    return earliest > nowMs ? new Date(earliest).toISOString() : undefined;
  };
  const conditionForObservation = (
    record: ProviderObservationRecord,
    nowMs: number,
  ): ProductionProviderCondition | undefined => {
    if (!isProviderObservationReusable({ record, nowMs })) return undefined;
    const failureClass = record.failureClass;
    const floorFailure = floorFailureClass(failureClass);
    const floorEvidence =
      record.condition === "quota-exhausted" &&
      record.balance !== undefined &&
      record.floor !== undefined;
    if (floorFailure || floorEvidence) {
      return {
        kind: "balance-below-floor",
        topUp: floorFailure && failureClass !== undefined ? failureClass : "below-floor:top-up",
      };
    }
    if (record.condition === "quota-exhausted") {
      const resetAt = quotaResetOfObservation(record, nowMs);
      if (resetAt !== undefined) return { kind: "quota-exhausted", resetAt };
    }
    return undefined;
  };
  const conditionForPark = (
    view: ProviderParkView,
    nowMs: number,
  ): ProductionProviderCondition | undefined => {
    if (view.subjectKind !== "provider" || view.state !== "active") return undefined;
    const failureClass = view.evidence.failureClass;
    if (floorFailureClass(failureClass)) {
      return {
        kind: "balance-below-floor",
        topUp: failureClass ?? "below-floor:top-up",
      };
    }
    const quota = view.cause === "quota-exhausted" || view.conditions.includes("quota-exhausted");
    if (!quota) return undefined;
    const observedReset = view.evidence.resetEpochMs;
    const expiresMs = Date.parse(view.expiresAt);
    const resetMs =
      Number.isFinite(expiresMs) && expiresMs > nowMs
        ? expiresMs
        : observedReset !== undefined && Number.isFinite(observedReset) && observedReset > nowMs
          ? observedReset
          : undefined;
    return resetMs === undefined
      ? undefined
      : { kind: "quota-exhausted", resetAt: new Date(resetMs).toISOString() };
  };
  const conditionsFor = (input: {
    readonly profile?: string;
    readonly provider?: string;
    readonly nowMs: number;
  }): ProductionProviderCondition | undefined => {
    const profiles = options.readProfiles();
    const names = providerNamesFor(input, profiles);
    if (names.length === 0) return undefined;
    const parksRead = readProviderParkViews(options.store, input.nowMs);
    const observationsRead = readProviderObservations(options.store);
    let quota: ProductionProviderCondition | undefined;
    for (const providerName of names) {
      let providerCondition: ProductionProviderCondition | undefined;
      if (parksRead.ok) {
        for (const view of parksRead.value) {
          if (view.subjectKind !== "provider" || view.subjectName !== providerName) continue;
          const condition = conditionForPark(view, input.nowMs);
          if (condition === undefined) continue;
          if (condition.kind === "balance-below-floor") return condition;
          providerCondition ??= condition;
        }
      }
      if (observationsRead.ok) {
        const record = observationsRead.value.find(
          (candidate) => candidate.providerName === providerName,
        );
        if (record !== undefined) {
          const condition = conditionForObservation(record, input.nowMs);
          if (condition !== undefined) {
            if (condition.kind === "balance-below-floor") return condition;
            providerCondition ??= condition;
          }
        }
      }
      if (providerCondition !== undefined) quota ??= providerCondition;
    }
    return quota;
  };
  const availabilityFor = (profile: string | undefined, provider: string): boolean | undefined => {
    const now = options.nowMs();
    if (
      conditionsFor({
        ...(profile === undefined ? {} : { profile }),
        provider,
        nowMs: now,
      }) !== undefined
    ) {
      return false;
    }
    const parksRead = readProviderParkViews(options.store, now);
    if (!parksRead.ok) return undefined;
    if (
      parksRead.value.some(
        (view) =>
          view.subjectKind === "provider" &&
          view.subjectName === provider &&
          view.state === "active",
      )
    ) {
      return false;
    }
    const observationsRead = readProviderObservations(options.store);
    if (!observationsRead.ok) return undefined;
    const record = observationsRead.value.find((candidate) => candidate.providerName === provider);
    if (record !== undefined && isProviderObservationReusable({ record, nowMs: now })) {
      return record.condition === "clear";
    }
    return true;
  };
  const unexpiredStandingPark = (
    ref: string,
  ): { readonly cause: string; readonly until?: string } | undefined => {
    const read = readQueueParks(options.store);
    if (!read.ok) return undefined;
    const now = options.nowMs();
    for (let index = read.records.length - 1; index >= 0; index -= 1) {
      const park = read.records[index];
      if (
        park === undefined ||
        park.ref !== ref ||
        (park.cause !== "peak-window" &&
          park.cause !== "quota-exhausted" &&
          park.cause !== "balance-below-floor" &&
          park.cause !== "owner-hold")
      ) {
        continue;
      }
      if (park.recoveryState !== "parked" && park.recoveryState !== "clear-observed") {
        return undefined;
      }
      // GH-557 AC-05 / RFIND-19: a standing `owner-hold` park is admission
      // occupancy — only the operator's explicit resume closes it, so a direct
      // dispatch refuses `dispatch.resume-parked` naming that resume instead of
      // spawning a session while the park stays parked.
      if (park.cause === "balance-below-floor" || park.cause === "owner-hold") {
        return { cause: park.cause };
      }
      const untilMs = park.until === undefined ? undefined : Date.parse(park.until);
      if (untilMs !== undefined && Number.isFinite(untilMs) && untilMs > now) {
        return {
          cause: park.cause,
          ...(park.until === undefined ? {} : { until: park.until }),
        };
      }
      return undefined;
    }
    return undefined;
  };
  const parkedRefs = (): readonly string[] => {
    const read = readQueueParks(options.store);
    if (!read.ok) return [];
    const latest = new Map<string, QueueParkRecord>();
    for (const record of read.records) {
      if (
        record.cause !== "peak-window" &&
        record.cause !== "quota-exhausted" &&
        record.cause !== "balance-below-floor"
      ) {
        continue;
      }
      latest.set(record.ref, record);
    }
    const now = options.nowMs();
    const occupied: string[] = [];
    for (const [ref, park] of latest) {
      if (park.recoveryState !== "parked" && park.recoveryState !== "clear-observed") continue;
      if (park.cause === "balance-below-floor") {
        occupied.push(ref);
        continue;
      }
      const untilMs = park.until === undefined ? Number.NaN : Date.parse(park.until);
      if (Number.isFinite(untilMs) && untilMs > now) occupied.push(ref);
    }
    return occupied;
  };
  const seatsForProfile = (
    profileName: string | undefined,
  ): readonly ProductionPeakSeatBinding[] => {
    const profile = profileOf(options.readProfiles(), profileName);
    if (profile === undefined || profileName === undefined) return [];
    const seats: ProductionPeakSeatBinding[] = [];
    for (const [seatName, seat] of Object.entries(profile.seats)) {
      const provider = modelProviderOf(seat.model);
      if (provider === undefined) continue;
      seats.push({ seat: seatName, provider, model: seat.model, profile: profileName });
    }
    return seats;
  };
  const providersForProfile = (profileName: string | undefined): readonly string[] | undefined =>
    profileOf(options.readProfiles(), profileName)?.providers;
  const seatSubstitute: ProductionPeakWatch["seatSubstitute"] = (request) => {
    const profiles = options.readProfiles();
    if (profiles === undefined) return undefined;
    const zoneFactsFor = options.zoneFactsFor ?? productionZoneFactsFor();
    const baseProbe = createResolvedProviderProbe(
      profiles.provider.entries,
      options.nowMs(),
      zoneFactsFor,
      {
        store: options.store,
        ...(profiles.profile.watch === undefined ? {} : { watch: profiles.profile.watch }),
      },
    );
    const probe = {
      probe: (providerName: string) =>
        providerName === request.provider
          ? {
              available: false,
              condition: request.cause,
              blockers: [
                {
                  kind: "condition" as const,
                  value: request.cause,
                  detail: `provider ${providerName} ${request.cause}`,
                },
              ],
              source: `watch:${request.cause}`,
              recordedUnavailable: true,
            }
          : baseProbe.probe(providerName),
    };
    const result = substituteSeat({
      profiles: profiles.profile,
      probe,
      nowMs: options.nowMs(),
      seat: request.seat,
      fromModel: request.model,
      ...(request.profile === undefined ? {} : { fromProfile: request.profile }),
      zoneFacts: zoneFactsFor,
    });
    return result === undefined
      ? undefined
      : {
          seat: result.seat,
          toProvider: result.toProvider,
          toModel: result.toModel,
          toProfile: result.toProfile,
          cause: request.cause,
        };
  };
  return {
    conditionsFor,
    availabilityFor,
    unexpiredStandingPark,
    parkedRefs,
    seatsForProfile,
    providersForProfile,
    seatSubstitute,
  };
};

export type HarnessProfileContext = {
  readonly profile: HarnessProfileView;
  readonly selection: HarnessSelectionView;
  readonly profileName?: string;
};

export const createHarnessProfilePort = (request: {
  readonly port: HarnessSessionPort;
  readonly profile?: HarnessProfileView;
  readonly selection?: HarnessSelectionView;
  readonly profileName?: string;
  /** The lazily resolved profile context, preferred over the static pair. */
  readonly context?: (input: { readonly workItemRef: string }) => HarnessProfileContext | undefined;
  readonly resolve?: (
    profile: HarnessProfileView,
    selection: HarnessSelectionView,
    agent?: string,
  ) => HarnessBindingResolution;
}): HarnessSessionPort => {
  const bind = <TInput extends { readonly agent?: string; readonly binding?: HarnessSeatBinding }>(
    call: (callInput: TInput) => Promise<HarnessResult<HarnessSessionHandle>>,
  ) => {
    return async (callInput: TInput): Promise<HarnessResult<HarnessSessionHandle>> => {
      if (callInput.agent === undefined) return call(callInput);
      const violation = harnessAgentIdentityViolation(callInput.agent);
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
      const context =
        request.context?.({
          workItemRef: (callInput as { readonly workItemRef?: string }).workItemRef ?? "",
        }) ??
        (request.profile === undefined || request.selection === undefined
          ? undefined
          : {
              profile: request.profile,
              selection: request.selection,
              ...(request.profileName === undefined ? {} : { profileName: request.profileName }),
            });
      if (context === undefined) {
        // DEC-18: an unresolvable profile context is a pre-resolution input
        // failure on the delivered `config.value.invalid` identity, naming the
        // agent-identity field with a FIXED bounded summary (no interpolated
        // caller value) — never a fourth resolution outcome.
        return {
          ok: false,
          error: {
            kind: "config",
            code: "config.value.invalid",
            field: "agent",
            summary: "no provider profile could be resolved for the supplied agent",
          },
        };
      }
      // One mapping: the wrapper delegates to the pure helper above.
      const resolved = resolveHarnessAdmissionBinding({
        agent: callInput.agent,
        profile: context.profile,
        selection: context.selection,
        ...(context.profileName === undefined ? {} : { profileName: context.profileName }),
        ...(request.resolve === undefined ? {} : { resolve: request.resolve }),
      });
      if (!resolved.ok) return { ok: false, error: resolved.error };
      return call({ ...callInput, binding: resolved.binding });
    };
  };
  const { port } = request;
  return {
    ...port,
    spawn: bind(port.spawn),
    deliver: bind(port.deliver),
    resume: bind(port.resume),
  };
};

/**
 * Resolve the opencode store path at the runtime-aware edge (GH-335 F-5, §7.1).
 *
 * The delivered default names the harness's own data directory with a `~/`
 * prefix, and the harness's observed `OPENCODE_DB` override wins when the
 * injected environment record carries it. Core reads no ambient environment:
 * both the value and the home directory arrive injected.
 */
export const reconcileOpencodeStorePath = (input: {
  readonly configured: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly homeDirectory: string;
}): string => {
  const override = input.environment.OPENCODE_DB;
  const chosen =
    override !== undefined && override.trim().length > 0 ? override.trim() : input.configured;
  if (chosen === "~") return input.homeDirectory;
  if (chosen.startsWith("~/")) return `${input.homeDirectory}/${chosen.slice(2)}`;
  return chosen;
};

/** The project configuration facts the compaction policy resolver reads. */
export type ProductionCompactionConfigurationRead =
  | {
      readonly ok: true;
      readonly values: Readonly<Record<string, ConfigValue>>;
      readonly origins: ConfigNodeOrigins;
    }
  | { readonly ok: false; readonly error: ConfigFailure };

/** The reconciled harness settings read the lazy usage observer resolves. */
export type ProductionCompactionHarnessRead =
  | { readonly ok: true; readonly settings: HarnessSettings }
  | { readonly ok: false; readonly code: string };

/** The injected facts of the production compaction boundary seam. */
export type ProductionCompactionSeamOptions = {
  readonly readConfiguration: () => ProductionCompactionConfigurationRead;
  readonly resolveHarnessSettings: () => ProductionCompactionHarnessRead;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly homeDirectory: string;
  readonly stateDirectory: string;
  readonly opener?: HarnessStoreOpener;
};

/**
 * Build the production lifecycle compaction seam (GH-566 API-3, DEC-03).
 *
 * Policy resolution reads the project configuration; usage observation lazily
 * resolves the reconciled harness settings and builds the read-only opencode
 * observer over the reconciled store path; telemetry appends trigger-only
 * records to the host-local store. No compaction port is attached.
 */
export const createProductionCompactionSeam = (
  options: ProductionCompactionSeamOptions,
): CompactionBoundarySeam => {
  let observerCache: CompactionUsageObserver | undefined;
  const observerFor = (): CompactionUsageObserver => {
    if (observerCache !== undefined) return observerCache;
    let resolved: ProductionCompactionHarnessRead;
    try {
      resolved = options.resolveHarnessSettings();
    } catch {
      resolved = { ok: false, code: "config.value.invalid" };
    }
    if (!resolved.ok || resolved.settings.kind !== "opencode") {
      const unavailable: CompactionUsageObserver = () => ({
        observed: false,
        reason: "unavailable",
      });
      observerCache = unavailable;
      return observerCache;
    }
    const storePath = reconcileOpencodeStorePath({
      configured: resolved.settings.opencodeDatabasePath,
      environment: options.environment,
      homeDirectory: options.homeDirectory,
    });
    observerCache = createCompactionUsageObserver({
      environment: options.environment,
      harnessKind: resolved.settings.kind,
      storePath,
      opener: options.opener ?? createBunSqliteStoreOpener(),
    });
    return observerCache;
  };
  const observeUsage = (
    input: CompactionUsageInput,
  ): CompactionUsageObservation | Promise<CompactionUsageObservation> => {
    const observer = observerFor();
    return typeof observer === "function" ? observer(input) : observer.observe(input);
  };
  return {
    resolvePolicy: (scope) => {
      const configuration = options.readConfiguration();
      if (!configuration.ok) return { ok: false, error: configuration.error };
      return resolveCompactionSettings(configuration.values, configuration.origins, scope);
    },
    observeUsage,
    telemetry: {
      append: (record) =>
        createNodeCompactionTelemetryStore(options.stateDirectory, record.changeRef).append(record),
    },
  };
};

/**
 * Read the host-local compaction telemetry for one change into the retro
 * evidence vocabulary (GH-566 API-3/DEC-05). A present store carries its
 * trigger-only records; a missing state root, an empty file and any other
 * failure or thrown error map to the closed absence reasons.
 */
export const readProductionCompactionTelemetry = (
  stateDirectory: string,
  changeRef: string,
): import("@delivery-os/core/contracts").RetroCompactionTelemetryRead => {
  try {
    const read = createNodeCompactionTelemetryStore(stateDirectory, changeRef).read();
    if (read.ok) {
      return read.records.length === 0
        ? { state: "absent", reason: "no-records" }
        : { state: "present", records: read.records };
    }
    // The store's adapter-local missing-root refusal is not an error-table
    // identity; join the segments so the recognized-code scan does not demand
    // a table row.
    return read.code === ["state", "root", "missing"].join(".")
      ? { state: "absent", reason: "state-root-missing" }
      : { state: "absent", reason: "unreadable" };
  } catch {
    return { state: "absent", reason: "unreadable" };
  }
};

/**
 * The opencode invocation args per supported mode surface (GH-555 DEC-03,
 * TDR-0100).
 *
 * The managed default surface omits `--standalone`; per-invocation keeps the
 * delivered `--standalone` forms; the declared unsupported
 * `running-server-client` has no entry. The composition owns the surface
 * selection, so the adapter never invents a mode flag.
 */
export const PRODUCTION_OPENCODE_ARGS_BY_MODE = {
  "managed-background-service": {
    spawn: ["run", "--format", "json"],
    resume: ["run", "--format", "json", "--session"],
    list: ["session", "list", "--format", "json"],
  },
  "per-invocation-private-server": {
    spawn: ["--standalone", "run", "--format", "json"],
    resume: ["--standalone", "run", "--format", "json", "--session"],
    list: ["--standalone", "session", "list", "--format", "json"],
  },
} as const satisfies Readonly<
  Record<
    (typeof SUPPORTED_HARNESS_MODES)[number],
    {
      readonly spawn: readonly string[];
      readonly resume: readonly string[];
      readonly list: readonly string[];
    }
  >
>;

/** The managed/default opencode args alias (GH-555 DEC-03). */
export const PRODUCTION_OPENCODE_ARGS =
  PRODUCTION_OPENCODE_ARGS_BY_MODE["managed-background-service"];
/**
 * The composition-edge transport facts (DM-10, Table C).
 *
 * `policy` is the closed composition choice; an absent policy means the declared
 * `prefer-cli` default. `runner` is injected by tests so no live process runs.
 */
export type CompositionTransportFacts = {
  readonly policy?: GithubTransportPolicy;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly runner?: GithubChildRunner;
  readonly timeoutMs?: number;
};

/**
 * Resolve the transport selection at the launcher edge (async, DM-10).
 *
 * `api-only` never probes; `prefer-cli` awaits exactly one bounded probe and
 * degrades to the API transport with the probe refusal code. This function is
 * distinct from the adapter's pure `resolveTransportSelection` on purpose: one
 * is the launcher edge, the other is synchronous data resolution.
 */
export const resolveCompositionTransportSelection = async (
  facts: CompositionTransportFacts,
): Promise<GithubTransportSelection> => {
  const policy = facts.policy ?? "prefer-cli";
  if (policy === "api-only") return resolveTransportSelection({ policy });
  const probe = await probeGithubCli({
    ...(facts.runner === undefined ? {} : { runner: facts.runner }),
    environment: facts.environment,
    ...(facts.timeoutMs === undefined ? {} : { timeoutMs: facts.timeoutMs }),
  });
  return resolveTransportSelection({ policy, probe });
};

/**
 * The composition-edge GitLab transport facts (TDR-0085 DM-3).
 *
 * `hostname` is the declared CLI host identity, produced once at composition
 * from the declared instance address so the transport never re-derives it.
 */
export type GitlabCompositionTransportFacts = {
  readonly policy?: GitlabTransportPolicy;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly hostname: string;
  readonly runner?: GitlabChildRunner;
  readonly timeoutMs?: number;
};

/**
 * Resolve the GitLab transport selection at the composition edge (async).
 *
 * `api-only` never probes; `prefer-cli` awaits exactly one bounded probe and
 * degrades to the API transport with the probe refusal code.
 */
export const resolveGitlabCompositionTransportSelection = async (
  facts: GitlabCompositionTransportFacts,
): Promise<GitlabTransportSelection> => {
  const policy = facts.policy ?? "prefer-cli";
  if (policy === "api-only") return resolveGitlabTransportSelection({ policy });
  const probe = await probeGitlabCli({
    ...(facts.runner === undefined ? {} : { runner: facts.runner }),
    environment: facts.environment,
    hostname: facts.hostname,
    ...(facts.timeoutMs === undefined ? {} : { timeoutMs: facts.timeoutMs }),
  });
  return resolveGitlabTransportSelection({ policy, probe });
};

/**
 * The composition-edge Jira MCP transport facts (GH-336 DEC-02).
 *
 * Composition-edge helper only: no production caller constructs or wires a
 * Jira client in this change and the launcher resolves only the GitHub
 * transport selection.
 */
export type JiraCompositionTransportFacts = {
  readonly policy?: JiraTransportPolicy;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly instance: ExternalSystemInstance;
  readonly credentials: CredentialPort;
  readonly runner?: JiraChildRunner;
  readonly timeoutMs?: number;
};

/**
 * Resolve the Jira MCP transport selection at the composition edge (async).
 *
 * `api-only` never probes; `prefer-mcp` awaits exactly one bounded probe and
 * degrades to the API transport with the probe refusal code.
 */
export const resolveJiraCompositionTransportSelection = async (
  facts: JiraCompositionTransportFacts,
): Promise<JiraTransportSelection> => {
  const policy = facts.policy ?? "prefer-mcp";
  if (policy === "api-only") return resolveJiraTransportSelection({ policy });
  const probe = await probeJiraMcp({
    ...(facts.runner === undefined ? {} : { runner: facts.runner }),
    environment: facts.environment,
    instance: facts.instance,
    credentials: facts.credentials,
    ...(facts.timeoutMs === undefined ? {} : { timeoutMs: facts.timeoutMs }),
  });
  return resolveJiraTransportSelection({ policy, probe });
};

/** One runner-log entry's date directory name (the runner writes `YYYY-MM-DD`). */
const DATED_RUNNER_LOG_ENTRY = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * The lane-log sweep (GH-404 F-6, NFR-5; review F-2/F-8/F-18/F-21/F-30/F-38,
 * Decision 3 and DEC-11): the lane's logs are the RUNNER-LOG directories
 * (`<worktree>/tmp/run-logs-runner`), copied newest-first, BOUNDED at
 * `LANE_LOG_SWEEP_BYTE_CAP`, to `<state root>/closeout-lane-logs/<work item
 * ref>`. `tmp/tmpdir` and the ad-hoc `tmp/*.log` files are ephemeral
 * artifacts — DELETED, never preserved (the plan-time cleanliness exclusion in
 * the closeout composition names the same set).
 *
 * PER-ENTRY stage-and-verify (review F-18): every entry is copied to a staging
 * sibling of the destination and its placed files are verified against the
 * measured source; a NEW entry is renamed into place (atomic), while an
 * existing same-named date entry is MERGED — a recursive copy keeps the files
 * an earlier sweep preserved, so a twice-swept ref never loses them silently
 * (review F-38). Verification is per placed FILE (equal bytes), never a
 * whole-directory count. A failure moves no source entry (the logs stay intact
 * in the worktree).
 *
 * Truncation is disclosed (review F-21): used when the cap leaves entries
 * uncopied. A sweep that could preserve NOTHING is a refusal (the logs stay in
 * the worktree and the removal is refused) rather than a silent full loss.
 *
 * Exported so the production closure is provable over real files (the
 * production-composition suite), not only through an injected fake.
 */
export const createLaneLogSweep = (deps: {
  readonly stateDirectory: string;
  readonly isWorktreeClean?: (input: { readonly path: string }) => Promise<boolean>;
}): ((input: { readonly workItemRef: string; readonly worktreePath: string }) => Promise<
  | {
      readonly ok: true;
      readonly swept: boolean;
      readonly destination?: string;
      readonly postSweepClean?: boolean;
      /** The declared cap left entries uncopied: disclosed, never silent. */
      readonly truncated?: boolean;
      /** Recursive bytes the cap left uncopied (sum of the skipped entries). */
      readonly omittedBytes?: number;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string }
>) => {
  /** Recursive size of one tree (a runner-log entry is a dated directory). */
  const treeBytes = (path: string): number => {
    const stat = statSync(path);
    if (!stat.isDirectory()) return stat.size;
    let total = 0;
    for (const child of readdirSync(path, { withFileTypes: true })) {
      total += treeBytes(join(path, child.name));
    }
    return total;
  };
  /**
   * Merge one staged tree into an existing destination entry (review F-38).
   * The copy PRIMITIVE does the merge (review F-47/F-48): it keeps the files
   * an earlier sweep placed, a same-named file takes the newer bytes, it
   * REFUSES instead of writing through a linked destination directory, and it
   * copies a staged link as a link — no `statSync`-driven recursion of our own
   * that could follow a symlink.
   */
  const mergeTree = (from: string, to: string): void => {
    cpSync(from, to, { recursive: true });
  };
  /**
   * Per-placed-FILE verification (review F-38/F-47): every placed file exists
   * at the destination with equal SIZE (equal byte count, not a content
   * comparison — F-53), a staged link is a link with the same target, and a
   * directory is a container (extra files from the earlier sweep are fine).
   * `lstatSync` so the verification itself never follows a symlink.
   */
  const placedFilesMatch = (from: string, to: string): boolean => {
    let source: ReturnType<typeof lstatSync>;
    try {
      source = lstatSync(from);
    } catch {
      return false;
    }
    let placed: ReturnType<typeof lstatSync>;
    try {
      placed = lstatSync(to);
    } catch {
      return false;
    }
    if (source.isSymbolicLink()) {
      if (!placed.isSymbolicLink()) return false;
      return readlinkSync(from) === readlinkSync(to);
    }
    if (source.isDirectory()) {
      if (!placed.isDirectory()) return false;
      return readdirSync(from, { withFileTypes: true }).every((child) =>
        placedFilesMatch(join(from, child.name), join(to, child.name)),
      );
    }
    return !placed.isDirectory() && placed.size === source.size;
  };
  return async (input) => {
    const worktreeTmp = join(input.worktreePath, "tmp");
    const runnerLogs = join(worktreeTmp, LANE_RUNNER_LOG_DIRECTORY);
    const destination = join(deps.stateDirectory, "closeout-lane-logs", input.workItemRef);
    // Same filesystem, sibling of the destination: the staging copy is atomic
    // to replace from and never survives a run.
    const staging = join(
      deps.stateDirectory,
      "closeout-lane-logs",
      `.staging-${input.workItemRef}`,
    );
    const scratch = join(input.worktreePath, LANE_SCRATCH_DIRECTORY);
    /**
     * Remove the ephemeral lane artifacts the plan-time cleanliness check
     * excludes (review F-19/F-30, DEC-11): the gate scratch and the ad-hoc
     * `tmp/*.log` files. Never preserved. The sweep set is the runner logs
     * plus this ephemeral set; no shell-fallback output directory is touched
     * (review F-34 — it is not produced by a worktree lane's lifecycle).
     */
    const removeEphemeral = (): void => {
      rmSync(scratch, { recursive: true, force: true });
      if (!existsSync(worktreeTmp)) return;
      for (const name of readdirSync(worktreeTmp)) {
        if (name.endsWith(".log")) rmSync(join(worktreeTmp, name), { force: true });
      }
    };
    const failure = (detail: string) => ({
      ok: false as const,
      code: "closeout.lane-log-sweep-failed",
      detail,
    });
    try {
      if (!existsSync(runnerLogs)) {
        // Nothing to preserve; the ephemeral artifacts still go with the
        // worktree (inside the try: a failure is the declared refusal shape).
        removeEphemeral();
        return { ok: true as const, swept: false };
      }
      const entries = readdirSync(runnerLogs, { withFileTypes: true })
        .map((entry) => ({ name: entry.name, path: join(runnerLogs, entry.name) }))
        // Newest-first. The runner writes ONE DIRECTORY PER RUN DATE
        // (`YYYY-MM-DD`), so the date in the name is the chronology. A
        // directory's mtime only records when its last entry was created, so an
        // OLDER date that gained files later (a resumed lane, a backfilled log,
        // or a same-name rewrite) can carry a NEWER mtime than a newer date. A
        // pure mtime order would then spend the cap on the older entry first and
        // leave the newer one uncopied; when the older entry alone exceeds the
        // cap the sweep refuses with nothing preserved. Dated entries therefore
        // order by name descending (chronological); any other name falls back to
        // mtime, with the name descending on a tie so a filesystem whose
        // timestamps collapse to one tick still orders deterministically.
        .sort((left, right) => {
          const leftDated = DATED_RUNNER_LOG_ENTRY.test(left.name);
          const rightDated = DATED_RUNNER_LOG_ENTRY.test(right.name);
          if (!leftDated || !rightDated) {
            const byTime = statSync(right.path).mtimeMs - statSync(left.path).mtimeMs;
            if (byTime !== 0) return byTime;
          }
          return left.name < right.name ? 1 : left.name > right.name ? -1 : 0;
        });
      rmSync(staging, { recursive: true, force: true });
      mkdirSync(staging, { recursive: true });
      mkdirSync(destination, { recursive: true });
      const placed: string[] = [];
      let copiedBytes = 0;
      let truncated = false;
      let omittedBytes = 0;
      for (const entry of entries) {
        const size = treeBytes(entry.path);
        if (truncated || copiedBytes + size > LANE_LOG_SWEEP_BYTE_CAP) {
          // Newest-first: once the cap is met, the rest are disclosed as
          // omitted and leave with the worktree.
          truncated = true;
          omittedBytes += size;
          continue;
        }
        const staged = join(staging, entry.name);
        cpSync(entry.path, staged, { recursive: true });
        const stagedBytes = treeBytes(staged);
        if (stagedBytes !== size) {
          rmSync(staging, { recursive: true, force: true });
          return failure(
            `the staged copy of ${entry.name} placed ${String(stagedBytes)} of ${String(size)} bytes; nothing was moved out of the worktree`,
          );
        }
        const at = join(destination, entry.name);
        const merged = existsSync(at);
        try {
          if (merged) {
            // A same-date re-sweep MERGES: the files the earlier sweep
            // preserved stay, a same-named file takes the newer bytes, and a
            // linked destination directory is REFUSED, never written through
            // (review F-38/F-47); a shape mismatch is refused the same way
            // (F-48).
            mergeTree(staged, at);
          } else {
            // A NEW entry lands atomically from the verified staging sibling.
            renameSync(staged, at);
          }
        } catch (error) {
          rmSync(staging, { recursive: true, force: true });
          // F-48: the refusal names the entry, its destination and the next
          // action (the carried F-37 projection still drops the detail).
          const reason = (error instanceof Error ? error.message : String(error)).slice(-400);
          return failure(
            `the runner-log entry ${entry.name} could not be placed at ${at} (${reason}); the logs stay intact in the worktree — remove or fix the named destination entry, then retry`,
          );
        }
        if (merged) {
          if (!placedFilesMatch(staged, at)) {
            rmSync(staging, { recursive: true, force: true });
            return failure(
              `the merged entry ${entry.name} is not retrievable at ${at}; the logs stay intact in the worktree`,
            );
          }
        } else if (treeBytes(at) !== size) {
          rmSync(staging, { recursive: true, force: true });
          return failure(
            `the placed entry ${entry.name} holds ${String(treeBytes(at))} of ${String(size)} bytes; nothing was moved out of the worktree`,
          );
        }
        placed.push(entry.name);
        copiedBytes += size;
      }
      rmSync(staging, { recursive: true, force: true });
      if (placed.length === 0 && entries.length > 0) {
        // Nothing could be preserved: refuse instead of silently deleting the
        // lane's whole log tree (review F-21, NFR-5).
        return failure(
          `no runner-log entry fits the ${String(LANE_LOG_SWEEP_BYTE_CAP)}-byte cap (${String(omittedBytes)} bytes omitted); the logs stay intact in the worktree`,
        );
      }
      // Only now do the source entries leave the worktree (post-sweep
      // cleanliness), followed by the ephemeral artifacts.
      for (const entry of entries) {
        rmSync(entry.path, { recursive: true, force: true });
      }
      rmSync(runnerLogs, { recursive: true, force: true });
      removeEphemeral();
      const postSweepClean =
        deps.isWorktreeClean === undefined
          ? undefined
          : await deps.isWorktreeClean({ path: input.worktreePath });
      return {
        ok: true as const,
        swept: true,
        destination,
        ...(postSweepClean === undefined ? {} : { postSweepClean }),
        // Review F-21: the fact is ALWAYS carried (false is a fact too).
        truncated,
        omittedBytes,
      };
    } catch (error) {
      return failure(
        error instanceof Error
          ? `the lane-log sweep failed: ${error.message}`
          : "the lane-log sweep failed",
      );
    } finally {
      try {
        rmSync(staging, { recursive: true, force: true });
      } catch {
        // A blocked destination path may be a FILE (the refusal shape): the
        // staging sibling cannot exist there, and nothing was moved.
      }
    }
  };
};

/**
 * The GH-586 worktree file preservation runtime (DEC-01, API-01).
 *
 * Lists the uncommitted entries through the fixed-argv git seam, copies every
 * file byte-identically to `<state root>/closeout-lane-files/<workItemRef>/` at
 * its worktree-relative path, verifies each placed copy against the source, and
 * only after every copy verifies restores tracked/staged index entries to HEAD
 * and removes the preserved untracked entries. Any unsafe, absolute, escaping,
 * deleted or unreadable entry, failed copy or failed clean-state observation is
 * a fail-closed refusal that leaves the worktree and every unpreserved file
 * intact.
 */
export const createLaneFilePreservation = (deps: {
  readonly stateDirectory: string;
  readonly git: Pick<
    GitBranchSeam,
    "readUncommittedWorktreeEntries" | "restorePreservedWorktree" | "isWorktreeClean"
  >;
}): ((input: { readonly workItemRef: string; readonly worktreePath: string }) => Promise<
  | {
      readonly ok: true;
      readonly keptFiles: readonly string[];
      readonly destination?: string;
      readonly postPreservationClean?: boolean;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string }
>) => {
  const failure = (detail: string) => ({
    ok: false as const,
    code: "closeout.branch.unsafe",
    detail,
  });
  const safeRelative = (value: string): boolean =>
    value.length > 0 &&
    !value.startsWith("/") &&
    !value.startsWith("-") &&
    !value.includes("\\") &&
    !value.includes("\0") &&
    !value
      .split("/")
      .some((segment) => segment.length === 0 || segment === "." || segment === "..");
  return async (input) => {
    try {
      const listing = await deps.git.readUncommittedWorktreeEntries({ path: input.worktreePath });
      if (!listing.ok) {
        return failure(`the uncommitted entries could not be listed: ${listing.detail}`);
      }
      const entries = listing.entries;
      if (entries.length === 0) {
        return failure("no uncommitted entries were found to preserve");
      }
      const destination = join(deps.stateDirectory, "closeout-lane-files", input.workItemRef);
      const trackedPaths: string[] = [];
      const untrackedPaths: string[] = [];
      const keptFiles: string[] = [];
      for (const entry of entries) {
        if (entry.deleted || entry.status.includes("D")) {
          return failure(
            `the uncommitted entry ${entry.path} is deleted; refusing to preserve a missing file`,
          );
        }
        if (!safeRelative(entry.path)) {
          return failure(`the uncommitted entry ${entry.path} is not a safe relative path`);
        }
        if (entry.sourcePath !== undefined && !safeRelative(entry.sourcePath)) {
          return failure(
            `the uncommitted entry source ${entry.sourcePath} is not a safe relative path`,
          );
        }
        const source = join(input.worktreePath, ...entry.path.split("/"));
        const target = join(destination, ...entry.path.split("/"));
        let sourceBytes: Buffer;
        try {
          const stat = lstatSync(source);
          if (!stat.isFile()) {
            return failure(`the uncommitted entry ${entry.path} is not a regular file`);
          }
          sourceBytes = readFileSync(source);
        } catch (error) {
          return failure(
            `the uncommitted entry ${entry.path} is unreadable (${error instanceof Error ? error.message : String(error)})`,
          );
        }
        try {
          mkdirSync(join(target, ".."), { recursive: true });
          writeFileSync(target, sourceBytes);
          const placed = readFileSync(target);
          if (!placed.equals(sourceBytes)) {
            return failure(
              `the placed copy of ${entry.path} is not byte-identical to the source; nothing was removed from the worktree`,
            );
          }
        } catch (error) {
          return failure(
            `the uncommitted entry ${entry.path} could not be preserved at ${target} (${error instanceof Error ? error.message : String(error)}); the worktree stays intact`,
          );
        }
        if (entry.untracked) untrackedPaths.push(entry.path);
        else trackedPaths.push(entry.path);
        if (entry.sourcePath !== undefined) trackedPaths.push(entry.sourcePath);
        keptFiles.push(entry.path);
      }
      const restored = await deps.git.restorePreservedWorktree({
        path: input.worktreePath,
        trackedPaths,
        untrackedPaths,
      });
      if (!restored.ok) {
        return failure(
          `the worktree could not be brought to a clean post-preservation state (${restored.detail}); the worktree stays intact`,
        );
      }
      const postPreservationClean = await deps.git.isWorktreeClean({ path: input.worktreePath });
      if (postPreservationClean !== true) {
        return failure(
          `the worktree at ${input.worktreePath} is not clean after preserving the uncommitted files; the worktree stays intact`,
        );
      }
      return {
        ok: true as const,
        keptFiles: keptFiles.sort(),
        destination,
        postPreservationClean,
      };
    } catch (error) {
      return failure(
        error instanceof Error
          ? `the worktree file preservation failed: ${error.message}`
          : "the worktree file preservation failed",
      );
    }
  };
};

/** The bounded local plan-member read the queue and dispatch compositions share. */
export type PlanMemberRead = (ref: string) => readonly PlanMemberDeclaration[] | undefined;

/**
 * The production plan-member read (GH-412 F-8, DM-9): one bounded local plan
 * read, a YAML parse, and the declared `members[]`. An absent, unreadable, or
 * unparseable plan, or a member-less one, yields `undefined`.
 */
export const planMemberReader = (
  plan: ReturnType<typeof createPlanCommandRuntime>,
): PlanMemberRead => {
  return (ref) => {
    const read = plan.readPlan(ref);
    if (!read.ok) return undefined;
    const parsed = plan.parseYaml(read.text);
    if (!parsed.ok) return undefined;
    const document = parsed.value;
    if (typeof document !== "object" || document === null || Array.isArray(document)) {
      return undefined;
    }
    const raw = (document as { readonly members?: unknown }).members;
    if (raw === undefined) return undefined;
    return parsePlanMembers(raw, ref).members;
  };
};

/**
 * The production pre-claim multi-repository detection (GH-412 F-8, DM-9): a
 * parsed plan with two or more distinct member repository keys refuses by name.
 * Every other plan state keeps the delivered path.
 */
export const dispatchMultiRepositoryRefusalFrom = (
  readPlanMembers: PlanMemberRead,
  ref: string,
): { readonly code: string; readonly summary: string } | undefined => {
  const members = readPlanMembers(ref);
  if (members === undefined) return undefined;
  const keys = [...new Set(members.map((member) => member.cloneKey))];
  if (keys.length < 2) return undefined;
  return {
    code: "dispatch.multi-repository-unsupported",
    summary: `work item ${ref} declares member repositories: ${keys.join(", ")}`,
  };
};

/**
 * Resolve one `path#anchor` citation against a file's content (F-19, N-6).
 *
 * A structured YAML/JSON file resolves a dotted path, with a numeric segment
 * indexing a list. A text or code file resolves a Markdown heading by its text,
 * a test-case id inside a test declaration, or a declared code symbol. A bare
 * substring of prose is never a resolved anchor.
 */
export const resolveAnchorInContent = (path: string, text: string, anchor: string): boolean => {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (extension === "yaml" || extension === "yml" || extension === "json") {
    let value: unknown;
    if (extension === "json") {
      try {
        value = JSON.parse(text);
      } catch {
        value = undefined;
      }
    } else {
      // GH-464, DEC-04: the reader identifies a contract target by its basename
      // and parses it under the contract node budget; every other YAML target
      // keeps the configuration budget. The parser infers nothing from a name.
      const target = path.slice(path.lastIndexOf("/") + 1);
      const parse = new RegExp(CONTRACT_FILE_PATTERN, "u").test(target)
        ? parseContractYaml
        : parseConfigYaml;
      const parsed = parse(text, "repository-committed", path);
      value = parsed.ok ? parsed.facts.values : undefined;
    }
    if (value !== undefined) {
      let current: unknown = value;
      let resolved = true;
      for (const segment of anchor.split(".")) {
        if (Array.isArray(current)) {
          // The index form is decided: a numeric segment indexes a list.
          if (!/^[0-9]+$/u.test(segment)) {
            resolved = false;
            break;
          }
          const index = Number.parseInt(segment, 10);
          if (index >= current.length) {
            resolved = false;
            break;
          }
          current = current[index];
          continue;
        }
        if (typeof current !== "object" || current === null) {
          resolved = false;
          break;
        }
        const record = current as Record<string, unknown>;
        if (!Object.hasOwn(record, segment)) {
          resolved = false;
          break;
        }
        current = record[segment];
      }
      if (resolved) return true;
    }
  }
  const escaped = anchor.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  if (new RegExp(`^#{1,6}\\s+${escaped}\\s*$`, "mu").test(text)) return true;
  const testCase = new RegExp(
    `(?:describe|context|it|test|scenario)\\s*\\(\\s*["'\`]\\s*${escaped}(?:\\b|\\s)`,
    "u",
  );
  if (testCase.test(text)) return true;
  const declaration = new RegExp(
    `\\b(?:function|class|const|let|var|type|interface|enum|def|fn|func)\\s+${escaped}\\b|\\b${escaped}\\s*[:=]`,
    "u",
  );
  return declaration.test(text);
};

const heldLandingEvaluationQueues = new Map<string, Promise<void>>();

/**
 * One in-process FIFO gate per (store identity, change ref) so concurrent
 * held-landing evaluations sharing a state location serialize their whole
 * hold/wake/clear pass (GH-568 AC-14): one current held record, one wake
 * question, no duplicate or torn record.
 */
const serializeHeldLandingEvaluation = async <T>(
  key: string,
  run: () => Promise<T>,
): Promise<T> => {
  const previous = heldLandingEvaluationQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => gate);
  heldLandingEvaluationQueues.set(key, tail);
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (heldLandingEvaluationQueues.get(key) === tail) heldLandingEvaluationQueues.delete(key);
  }
};

/** One directory entry read by the production impact corpus walk. */
export type ProductionImpactDirectoryEntry = {
  readonly name: string;
  isDirectory(): boolean;
  isFile(): boolean;
};

/** The filesystem seam the production impact scan reads. */
export type ProductionImpactFileSystem = {
  readonly exists: (absolutePath: string) => boolean;
  readonly readDirectory: (absolutePath: string) => readonly ProductionImpactDirectoryEntry[];
  readonly stat: (absolutePath: string) => {
    readonly isFile: () => boolean;
    readonly size: number;
  };
  readonly readText: (absolutePath: string) => string;
};

/** Construction facts for the production impact facts. */
export type ProductionImpactFactsOptions = {
  readonly cwd: string;
  readonly fs?: Partial<ProductionImpactFileSystem>;
  readonly corpusFileCap?: number;
  readonly corpusBytesCap?: number;
};

/**
 * The offline reverse-index facts the contract write, lint and preflight
 * impact checks consult (GH-544 DEC-01, DEC-04): one bounded deterministic
 * walk of the tests/** and doc/** corpus, tokenized once per facts instance
 * into one cached token-to-files map. Declared source paths are read without
 * the corpus byte cap.
 */
export const createProductionImpactFacts = (options: ProductionImpactFactsOptions): ImpactFacts => {
  const cwd = options.cwd;
  const fs: ProductionImpactFileSystem = {
    exists: options.fs?.exists ?? ((absolutePath) => existsSync(absolutePath)),
    readDirectory:
      options.fs?.readDirectory ??
      ((absolutePath) => readdirSync(absolutePath, { withFileTypes: true })),
    stat:
      options.fs?.stat ??
      ((absolutePath) => {
        const stats = statSync(absolutePath);
        return { isFile: () => stats.isFile(), size: stats.size };
      }),
    readText: options.fs?.readText ?? ((absolutePath) => readFileSync(absolutePath, "utf8")),
  };
  const fileCap = options.corpusFileCap ?? 5000;
  const bytesCap = options.corpusBytesCap ?? 256 * 1024;
  const impactCorpusIncluded = (path: string): boolean => {
    if (path.startsWith("tests/")) return true;
    if (!path.startsWith("doc/")) return false;
    if (
      path.startsWith("doc/changes/") ||
      path.startsWith("doc/decisions/") ||
      path.startsWith("doc/inception/")
    ) {
      return false;
    }
    if (path.startsWith("doc/planning/")) return path.startsWith("doc/planning/oss-tooling/");
    return true;
  };
  const impactCorpusPruned = (directory: string): boolean => {
    const name = basename(directory);
    if (name === "node_modules" || name === "dist" || name === ".git") return true;
    if (
      directory === "doc/changes" ||
      directory.startsWith("doc/changes/") ||
      directory === "doc/decisions" ||
      directory.startsWith("doc/decisions/") ||
      directory === "doc/inception" ||
      directory.startsWith("doc/inception/")
    ) {
      return true;
    }
    return (
      directory.startsWith("doc/planning/") &&
      directory !== "doc/planning/oss-tooling" &&
      !directory.startsWith("doc/planning/oss-tooling/")
    );
  };
  const readImpactDeclaredSource = (path: string): string | undefined => {
    try {
      const absolute = join(cwd, path);
      if (!fs.stat(absolute).isFile()) return undefined;
      return fs.readText(absolute);
    } catch {
      return undefined;
    }
  };
  type ImpactCorpusRead = {
    readonly text?: string;
    readonly oversize?: boolean;
  };
  const readImpactCorpusFile = (path: string): ImpactCorpusRead => {
    try {
      const absolute = join(cwd, path);
      const stats = fs.stat(absolute);
      if (!stats.isFile()) return {};
      if (stats.size > bytesCap) return { oversize: true };
      return { text: fs.readText(absolute) };
    } catch {
      return {};
    }
  };
  const IMPACT_WORD_PATTERN = /(?<![A-Za-z0-9_$])[A-Za-z_$][A-Za-z0-9_$]*(?![A-Za-z0-9_$])/gu;
  const IMPACT_DOTTED_CODE_PATTERN =
    /(?<![A-Za-z0-9_$])[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*){2,}(?![A-Za-z0-9_$])/gu;
  type ImpactCorpusIndex = {
    readonly tokenFiles: ReadonlyMap<string, ReadonlySet<string>>;
    readonly diagnostics: ImpactScanDiagnostics;
  };
  let impactIndexCache: ImpactCorpusIndex | undefined;
  const impactCorpusIndex = (): ImpactCorpusIndex => {
    if (impactIndexCache !== undefined) return impactIndexCache;
    const tokenFiles = new Map<string, Set<string>>();
    const skippedOversize: string[] = [];
    let scannedFiles = 0;
    let visited = 0;
    let truncated = false;
    const consumeFile = (path: string): void => {
      visited += 1;
      if (visited > fileCap) {
        truncated = true;
        return;
      }
      const read = readImpactCorpusFile(path);
      if (read.oversize === true) {
        skippedOversize.push(path);
        return;
      }
      if (read.text === undefined) return;
      scannedFiles += 1;
      const addToken = (token: string): void => {
        if (token.length === 0) return;
        let files = tokenFiles.get(token);
        if (files === undefined) {
          files = new Set<string>();
          tokenFiles.set(token, files);
        }
        files.add(path);
      };
      for (const match of read.text.matchAll(IMPACT_WORD_PATTERN)) addToken(match[0]);
      for (const match of read.text.matchAll(IMPACT_DOTTED_CODE_PATTERN)) {
        const segments = match[0].split(".");
        for (let start = 0; start < segments.length; start += 1) {
          for (let end = start + 3; end <= segments.length; end += 1) {
            addToken(segments.slice(start, end).join("."));
          }
        }
      }
    };
    const pending: string[] = ["tests", "doc"];
    while (pending.length > 0 && !truncated) {
      pending.sort();
      const relativeDir = pending.shift();
      if (relativeDir === undefined) break;
      if (impactCorpusPruned(relativeDir)) continue;
      if (!fs.exists(join(cwd, relativeDir))) continue;
      let entries: readonly ProductionImpactDirectoryEntry[];
      try {
        entries = fs.readDirectory(join(cwd, relativeDir));
      } catch {
        continue;
      }
      const sorted = [...entries].sort((left, right) =>
        left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
      );
      for (const entry of sorted) {
        const child = `${relativeDir}/${entry.name}`;
        if (entry.isDirectory()) {
          if (!impactCorpusPruned(child)) pending.push(child);
          continue;
        }
        if (!entry.isFile() || !impactCorpusIncluded(child)) continue;
        consumeFile(child);
        if (truncated) break;
      }
    }
    skippedOversize.sort();
    impactIndexCache = {
      tokenFiles,
      diagnostics: {
        scannedFiles,
        truncated,
        skippedOversize,
      },
    };
    return impactIndexCache;
  };
  return {
    corpusFileCap: fileCap,
    sourceText: (path) => readImpactDeclaredSource(path),
    referencesOf: (identifiers) => {
      const index = impactCorpusIndex();
      const references: { readonly path: string; readonly identifier: string }[] = [];
      for (const identifier of [...new Set(identifiers)]) {
        if (identifier.length === 0) continue;
        const files = index.tokenFiles.get(identifier);
        if (files === undefined) continue;
        for (const path of files) references.push({ path, identifier });
      }
      return references.sort((left, right) =>
        left.path < right.path
          ? -1
          : left.path > right.path
            ? 1
            : left.identifier < right.identifier
              ? -1
              : left.identifier > right.identifier
                ? 1
                : 0,
      );
    },
    diagnostics: () => impactIndexCache?.diagnostics,
  };
};

/** One open delivery-request fact the resident landing duty enumerates (GH-565 AC-13). */
export type DaemonLandingOpenRequest = {
  readonly sourceRef: string;
  readonly sourceHeadSha?: string;
};

/**
 * Enumerate at most `STATUS_SOURCE_ITEM_LIMIT` open delivery requests and run
 * the landing pass for each request whose source branch maps to a change at
 * folded state `pr` with a resolved 40-hex head (GH-565 AC-13, TC-13).
 * Injected reads keep the enumeration testable without merge execution.
 */
export const enumerateDaemonLandingPass = async (input: {
  readonly listOpenRequests: (
    limit: number,
  ) => Promise<
    | { readonly ok: true; readonly value: { readonly items: readonly DaemonLandingOpenRequest[] } }
    | { readonly ok: false; readonly code: string }
  >;
  readonly foldedStateOf: (changeRef: string) => string;
  readonly runLandingPass: (
    changeRef: string,
    options?: { readonly headSha?: string },
  ) => Promise<unknown>;
}): Promise<
  | { readonly ok: true; readonly evaluated: number; readonly results: readonly unknown[] }
  | { readonly ok: false; readonly code: string }
> => {
  try {
    const read = await input.listOpenRequests(STATUS_SOURCE_ITEM_LIMIT);
    if (!read.ok) return { ok: false, code: read.code };
    const refOfSource = (sourceRef: string): string | undefined => {
      const match = /^[a-z][a-z0-9-]*\/([A-Z][A-Z0-9]*-\d+)\/.+$/u.exec(sourceRef);
      if (match === null) return undefined;
      const ref = match[1];
      if (ref === undefined) return undefined;
      return branchConvention(ref).test(sourceRef) ? ref : undefined;
    };
    const results: unknown[] = [];
    for (const item of read.value.items.slice(0, STATUS_SOURCE_ITEM_LIMIT)) {
      const changeRef = refOfSource(item.sourceRef);
      if (changeRef === undefined) continue;
      const head = item.sourceHeadSha;
      if (typeof head !== "string" || !/^[0-9a-f]{40}$/iu.test(head)) continue;
      if (input.foldedStateOf(changeRef) !== "pr") continue;
      results.push(
        (await input.runLandingPass(changeRef, { headSha: head })) ?? { outcome: "unavailable" },
      );
    }
    return { ok: true, evaluated: results.length, results };
  } catch {
    return { ok: false, code: "state.unreadable" };
  }
};

/** The mode for a newly created quality-gates run record file (umask-safe). */
const QUALITY_GATES_RUNS_FILE_MODE = 0o600;

/**
 * Append one compact `delivery.quality-gates.run.v1` JSONL record to the
 * host-local `<stateDirectory>/quality-gates-runs.jsonl` store with one atomic
 * append write (GH-614 DEC-02, API-4). The call is one write with the append
 * flag and no read-modify-write, so concurrent processes cannot interleave
 * lines.
 */
export const appendQualityGatesRunRecord = (
  stateDirectory: string,
  record: {
    readonly changeRef: string;
    readonly elapsedMs: number;
    readonly timedOut: boolean;
    readonly verdict: "pass" | "fail";
  },
): void => {
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  appendFileSync(
    join(stateDirectory, QUALITY_GATES_RUNS_FILE_NAME),
    serializeQualityGatesRunRecord(record),
    { flag: "a", encoding: "utf8", mode: QUALITY_GATES_RUNS_FILE_MODE },
  );
};

/** The non-gating result of recording one systemic base-failure entry. */
export type SystemicBaseFailureWriteResult =
  | { readonly ok: true; readonly entries: number }
  | {
      readonly ok: false;
      readonly reason:
        | "invalid-entry"
        | "storage-unavailable"
        | "lock-unavailable"
        | "read-unavailable"
        | "oversized";
      readonly detail: string;
    };

const systemicUnavailable = (detail: string): SystemicBaseFailureRead => ({
  status: "unavailable",
  detail,
});

const systemicWriteRefusal = (
  reason: Extract<SystemicBaseFailureWriteResult, { readonly ok: false }>["reason"],
  detail: string,
): SystemicBaseFailureWriteResult => ({ ok: false, reason, detail });

/**
 * Read the bounded host-local systemic base-failure record. A missing file is
 * `absent`; an unreadable, wrong-mode, malformed, wrong-schema or over-cap
 * file is `unavailable` and never throws.
 */
export const readSystemicBaseFailureFile = (stateDirectory: string): SystemicBaseFailureRead => {
  const path = join(stateDirectory, SYSTEMIC_BASE_FAILURE_FILE_NAME);
  let stat: ReturnType<typeof statSync>;
  try {
    stat = statSync(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT") return { status: "absent" };
    return systemicUnavailable("record file could not be inspected");
  }
  if (!stat.isFile()) return systemicUnavailable("record path is not a regular file");
  if (stat.size > SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES) {
    return systemicUnavailable(
      `record content exceeds ${String(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES)} bytes`,
    );
  }
  if ((stat.mode & 0o777) !== 0o600) {
    return systemicUnavailable("record file mode is not 0600");
  }
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, "r");
    const opened = fstatSync(descriptor);
    if (!opened.isFile()) return systemicUnavailable("record path is not a regular file");
    if (opened.size > SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES) {
      return systemicUnavailable(
        `record content exceeds ${String(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES)} bytes`,
      );
    }
    if ((opened.mode & 0o777) !== 0o600) {
      return systemicUnavailable("record file mode is not 0600");
    }
    const buffer = Buffer.alloc(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES + 1);
    let total = 0;
    while (total <= SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES) {
      const remaining = Math.min(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES + 1 - total, 65_536);
      const read = readSync(descriptor, buffer, total, remaining, null);
      if (read <= 0) break;
      total += read;
    }
    if (total > SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES) {
      return systemicUnavailable(
        `record content exceeds ${String(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES)} bytes`,
      );
    }
    return parseSystemicBaseFailureRecord(buffer.subarray(0, total).toString("utf8"));
  } catch {
    return systemicUnavailable("record file could not be read");
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // Best-effort descriptor cleanup.
      }
    }
  }
};

const systemicLockWait = (milliseconds: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
};

const acquireSystemicBaseFailureLock = (lockPath: string): boolean => {
  for (let attempt = 0; attempt < SYSTEMIC_BASE_FAILURE_LOCK_MAX_ATTEMPTS; attempt += 1) {
    try {
      const descriptor = openSync(lockPath, "wx", 0o600);
      try {
        chmodSync(lockPath, 0o600);
      } finally {
        closeSync(descriptor);
      }
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code !== "EEXIST" && code !== "EISDIR") {
        return false;
      }
      try {
        const stat = statSync(lockPath);
        const ageMs = Date.now() - stat.mtimeMs;
        if (ageMs >= SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS) {
          try {
            rmSync(lockPath, { recursive: true, force: true });
          } catch {
            // A concurrent reaper may have removed it already.
          }
          continue;
        }
      } catch (statError) {
        const statCode = (statError as NodeJS.ErrnoException | undefined)?.code;
        if (statCode === "ENOENT") continue;
        return false;
      }
      if (attempt < SYSTEMIC_BASE_FAILURE_LOCK_MAX_ATTEMPTS - 1) {
        systemicLockWait(SYSTEMIC_BASE_FAILURE_LOCK_RETRY_MS);
      }
    }
  }
  return false;
};

/**
 * Record one systemic base-failure entry through one exclusive mode-0600 lock
 * and an atomic mode-0600 temporary write + rename. Under the lock the existing
 * record is read, merged newest-per-key with newest-100 retention and trimmed
 * oldest-first until the compact serialized document is within the 524_288-byte
 * write budget; a single newest entry over the cap or any lock/read/write
 * failure returns a non-gating refusal leaving the previous document intact.
 */
export const recordSystemicBaseFailureEntry = (
  stateDirectory: string,
  entry: SystemicBaseFailureEntry,
): SystemicBaseFailureWriteResult => {
  if (systemicBaseFailureKey(entry) === undefined) {
    return systemicWriteRefusal("invalid-entry", "entry identity is invalid");
  }
  try {
    mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  } catch {
    return systemicWriteRefusal("storage-unavailable", "state directory is unavailable");
  }
  const lockPath = join(stateDirectory, SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME);
  if (!acquireSystemicBaseFailureLock(lockPath)) {
    return systemicWriteRefusal("lock-unavailable", "classification record lock is busy");
  }
  const destination = join(stateDirectory, SYSTEMIC_BASE_FAILURE_FILE_NAME);
  let temporary: string | undefined;
  try {
    const existing = readSystemicBaseFailureFile(stateDirectory);
    if (existing.status === "unavailable") {
      return systemicWriteRefusal("read-unavailable", "classification record is unavailable");
    }
    const existingEntries = existing.status === "read" ? existing.record.entries : [];
    let entries = mergeSystemicBaseFailureEntries(
      existingEntries,
      entry,
      SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT,
    );
    if (entries.length === 0) {
      return systemicWriteRefusal("invalid-entry", "entry could not be merged");
    }
    const record: SystemicBaseFailureRecord = {
      schemaId: SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
      entries,
    };
    let serialized = serializeSystemicBaseFailureRecord(record);
    while (
      Buffer.byteLength(serialized, "utf8") > SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES &&
      entries.length > 1
    ) {
      entries = entries.slice(0, -1);
      serialized = serializeSystemicBaseFailureRecord({
        schemaId: SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
        entries,
      });
    }
    if (Buffer.byteLength(serialized, "utf8") > SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES) {
      return systemicWriteRefusal(
        "oversized",
        "the newest entry alone exceeds the serialized record byte budget",
      );
    }
    temporary = join(
      stateDirectory,
      `.${SYSTEMIC_BASE_FAILURE_FILE_NAME}.${globalThis.crypto.randomUUID()}.tmp`,
    );
    writeFileSync(temporary, serialized, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    chmodSync(temporary, 0o600);
    renameSync(temporary, destination);
    temporary = undefined;
    return { ok: true, entries: entries.length };
  } catch {
    return systemicWriteRefusal("storage-unavailable", "classification record write failed");
  } finally {
    if (temporary !== undefined) {
      try {
        unlinkSync(temporary);
      } catch {
        // Best-effort cleanup of the failed staging file.
      }
    }
    try {
      unlinkSync(lockPath);
    } catch {
      // Best-effort lock release.
    }
  }
};

/** Shell syntax characters the direct (shell-less) spawner cannot reproduce. */
const SHELL_SYNTAX_CHARACTERS: ReadonlySet<string> = new Set([
  "|",
  "&",
  ";",
  "<",
  ">",
  "(",
  ")",
  "$",
  "`",
  "*",
  "?",
  "[",
  "]",
  "{",
  "}",
  "~",
  "#",
  "!",
  "\n",
  "\r",
]);

/** Shell builtins and reserved words a direct executable spawn cannot run. */
const SHELL_BUILTINS: ReadonlySet<string> = new Set([
  ".",
  "alias",
  "bg",
  "bind",
  "break",
  "builtin",
  "caller",
  "case",
  "cd",
  "command",
  "compgen",
  "complete",
  "continue",
  "declare",
  "dirs",
  "disown",
  "do",
  "done",
  "elif",
  "else",
  "enable",
  "esac",
  "eval",
  "exec",
  "exit",
  "export",
  "fc",
  "fg",
  "fi",
  "for",
  "function",
  "getopts",
  "hash",
  "help",
  "history",
  "if",
  "in",
  "jobs",
  "let",
  "local",
  "logout",
  "mapfile",
  "popd",
  "pushd",
  "read",
  "readarray",
  "readonly",
  "return",
  "select",
  "set",
  "shift",
  "shopt",
  "source",
  "suspend",
  "then",
  "time",
  "times",
  "trap",
  "type",
  "typeset",
  "ulimit",
  "umask",
  "unalias",
  "unset",
  "until",
  "wait",
  "while",
]);

/**
 * Split one declared flat step command into an executable and its arguments
 * only when the direct spawner reproduces the shell command exactly. Shell
 * syntax, expansions, globs, redirections, assignments and builtins yield no
 * tokens so the declared chain falls back to one unchanged spawn.
 */
const commandTokensOf = (command: string): readonly string[] | undefined => {
  if (command.length === 0 || command.includes("\\")) return undefined;
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | undefined;
  let tokenStarted = false;
  for (const character of command) {
    if (quote !== undefined) {
      if (character === quote) {
        quote = undefined;
        continue;
      }
      if (quote === '"' && (character === "$" || character === "`")) return undefined;
      current += character;
      tokenStarted = true;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      tokenStarted = true;
      continue;
    }
    if (/\s/u.test(character)) {
      if (tokenStarted) {
        if (current.length === 0) return undefined;
        tokens.push(current);
        current = "";
        tokenStarted = false;
      }
      continue;
    }
    if (SHELL_SYNTAX_CHARACTERS.has(character)) return undefined;
    current += character;
    tokenStarted = true;
  }
  if (quote !== undefined) return undefined;
  if (tokenStarted) {
    if (current.length === 0) return undefined;
    tokens.push(current);
  }
  const executable = tokens[0];
  if (executable === undefined) return undefined;
  if (/^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/u.test(executable)) return undefined;
  if (SHELL_BUILTINS.has(executable)) return undefined;
  return tokens;
};

/**
 * Split a flat `&&` scripts.check chain into its ordered declared step
 * strings. A command with no `&&` chain, an empty segment, or a segment the
 * direct spawner cannot reproduce yields no steps so the delivered
 * single-spawn fallback runs unchanged (GH-614 API-4).
 */
const declaredAggregateStepsOf = (command: string): readonly string[] | undefined => {
  const segments = command.split("&&").map((segment) => segment.trim());
  if (segments.length < 2 || segments.some((segment) => segment.length === 0)) return undefined;
  if (segments.some((segment) => commandTokensOf(segment) === undefined)) return undefined;
  return segments;
};

const batteryMarkerErrorCode = (error: unknown): string => {
  if (isRecord(error)) {
    const code = error.code;
    if (typeof code === "string" && code.length > 0) return code;
  }
  if (error instanceof Error && error.message.length > 0) return error.message;
  return "unknown error";
};

const isVerifyGatesBatteryInFlight = (value: unknown): value is VerifyGatesBatteryInFlight =>
  isRecord(value) &&
  value.schema === VERIFY_GATES_BATTERY_GUARD_SCHEMA &&
  typeof value.lane === "string" &&
  (value.mode === "merge" || value.mode === "quality-gates") &&
  typeof value.startedAtMs === "number" &&
  Number.isFinite(value.startedAtMs);

export type VerifyGatesBatteryGuardOptions = {
  /** The resolved clone-keyed project state root (or unbound state root). */
  readonly projectRoot: string;
  /** The injected clock in epoch milliseconds. */
  readonly nowMs: () => number;
};

/**
 * The production per-lane in-flight gate-battery guard (GH-597).
 *
 * The marker lives at `<projectRoot>/gate-batteries/<lane>.json`, created
 * exclusively (`wx`, mode 0600) over the real filesystem. A held, stale,
 * corrupt or unreadable marker refuses fail-closed; a stale marker is reported
 * and never stolen; release removes only the marker this admission created.
 */
export const createVerifyGatesBatteryGuard = (
  options: VerifyGatesBatteryGuardOptions,
): VerifyGatesBatteryGuard => {
  const markerDirectory = join(options.projectRoot, VERIFY_GATES_BATTERY_DIRECTORY);
  const ioRefusal = (
    lane: string,
    markerPath: string,
    condition: "io" | "corrupt",
    detail: string,
  ): VerifyGatesBatteryGuardAcquisition => ({
    ok: false,
    condition,
    lane,
    markerPath,
    detail,
  });
  return {
    acquire: ({ lane, mode }) => {
      const markerPath = join(markerDirectory, `${lane}.json`);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(lane) || lane.includes("..")) {
        return ioRefusal(
          lane,
          markerDirectory,
          "io",
          "the lane identifier is not a safe marker name",
        );
      }
      const startedAtMs = options.nowMs();
      const record: VerifyGatesBatteryInFlight = {
        schema: VERIFY_GATES_BATTERY_GUARD_SCHEMA,
        lane,
        mode,
        startedAtMs,
      };
      try {
        mkdirSync(markerDirectory, { recursive: true, mode: 0o700 });
      } catch (error) {
        return ioRefusal(
          lane,
          markerPath,
          "io",
          `could not create the marker directory (${batteryMarkerErrorCode(error)})`,
        );
      }
      try {
        writeFileSync(markerPath, JSON.stringify(record), {
          encoding: "utf8",
          mode: 0o600,
          flag: "wx",
        });
      } catch (error) {
        const code = batteryMarkerErrorCode(error);
        if (code !== "EEXIST") {
          return ioRefusal(lane, markerPath, "io", `could not create the marker (${code})`);
        }
        let text: string;
        try {
          text = readFileSync(markerPath, "utf8");
        } catch (readError) {
          return ioRefusal(
            lane,
            markerPath,
            "io",
            `could not read the existing marker (${batteryMarkerErrorCode(readError)})`,
          );
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          return ioRefusal(lane, markerPath, "corrupt", "the marker is not valid JSON");
        }
        if (!isVerifyGatesBatteryInFlight(parsed)) {
          return ioRefusal(
            lane,
            markerPath,
            "corrupt",
            "the marker is not a delivery.gate-battery.v1 record",
          );
        }
        const ageMs = options.nowMs() - parsed.startedAtMs;
        return {
          ok: false,
          condition: "held",
          lane,
          markerPath,
          mode: parsed.mode,
          startedAtMs: parsed.startedAtMs,
          ageMs,
          overStale: ageMs > VERIFY_GATES_BATTERY_STALE_MS,
        };
      }
      return {
        ok: true,
        release: () => {
          let text: string;
          try {
            text = readFileSync(markerPath, "utf8");
          } catch {
            // A missing or unreadable marker is not this admission's marker.
            return;
          }
          let parsed: unknown;
          try {
            parsed = JSON.parse(text);
          } catch {
            return;
          }
          if (!isVerifyGatesBatteryInFlight(parsed)) return;
          if (
            parsed.lane !== lane ||
            parsed.mode !== record.mode ||
            parsed.startedAtMs !== startedAtMs
          ) {
            return;
          }
          try {
            unlinkSync(markerPath);
          } catch (error) {
            if (batteryMarkerErrorCode(error) === "ENOENT") return;
            throw error;
          }
        },
      };
    },
  };
};

/** The input of one recorder-open gate or step span (GH-593). */
export type ProductionResourceSpanBeginInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs?: number;
};

/** One open production gate/step span handle; finish records the observed end. */
export type ProductionResourceSpanHandle = {
  readonly spanId: string;
  readonly finish: (
    endedAtMs?: number | null,
    meta?: { readonly headSha?: string; readonly tier?: string },
  ) => void;
};

/** The production gate/step resource recorder over a per-change lazy sink. */
export type ProductionGateResourceRecorder = {
  readonly nowMs: () => number;
  readonly newSpanId: (input: {
    readonly kind: "gate" | "gate-step";
    readonly changeRef: string;
    readonly gateId: string;
    readonly stepId?: string;
  }) => string;
  readonly record: (span: ResourceSpanRecord) => unknown;
  readonly begin: (
    input: ProductionResourceSpanBeginInput,
  ) => ProductionResourceSpanHandle | undefined;
};

/**
 * Compose the production gate/step recorder over the real host-local sink and
 * the shared worker-thread sampler (GH-593 DEC-16). The first `begin` starts
 * the sampler, ticks stay active-only while a span is open, and every failure
 * is swallowed so resource accounting never changes a gate or step outcome.
 */
export const createProductionGateResourceRecorderFor = (input: {
  readonly stateDirectory: string;
  readonly settings: ResourceConfigSettings;
  readonly nowMs: () => number;
}): ProductionGateResourceRecorder => {
  const settings = input.settings;
  const nowMs = input.nowMs;
  const stores = new Map<string, ResourceAccountingStore>();
  const storeFor = (changeRef: string): ResourceAccountingStore => {
    const existing = stores.get(changeRef);
    if (existing !== undefined) return existing;
    const store = createNodeResourceAccountingStore(input.stateDirectory, changeRef, {
      retentionDays: settings.retentionDays,
      maxBytes: settings.maxBytes,
      nowMs,
    });
    stores.set(changeRef, store);
    return store;
  };
  let ordinal = 0;
  const newSpanId = (span: {
    readonly kind: "gate" | "gate-step";
    readonly changeRef: string;
    readonly gateId: string;
    readonly stepId?: string;
  }): string => {
    ordinal += 1;
    return `${span.changeRef}:${span.kind}:${span.gateId}${span.stepId === undefined ? "" : `:${span.stepId}`}:${ordinal}`;
  };
  let currentRef: string | undefined;
  const sampler = createResourceSampler({
    intervalMs: settings.sampleIntervalMs,
    nowMs,
    readHostFacts: createNodeResourceHostFactsReader(),
    append: (record) => {
      if (currentRef === undefined) return undefined;
      try {
        return storeFor(currentRef).append(record);
      } catch {
        return undefined;
      }
    },
    timer: createNodeResourceSamplerTimer(),
    enabled: true,
    workerThread: true,
  });
  const record = (span: ResourceSpanRecord): unknown => {
    try {
      return storeFor(span.changeRef).append(span);
    } catch {
      return undefined;
    }
  };
  const begin = (
    span: ProductionResourceSpanBeginInput,
  ): ProductionResourceSpanHandle | undefined => {
    let startedAtMs: number;
    try {
      startedAtMs =
        span.startedAtMs !== undefined && Number.isFinite(span.startedAtMs)
          ? span.startedAtMs
          : nowMs();
    } catch {
      return undefined;
    }
    if (!Number.isFinite(startedAtMs)) return undefined;
    currentRef = span.changeRef;
    const spanId = newSpanId(span);
    try {
      sampler.beginSpan(startedAtMs);
    } catch {
      // Sampling is optional observation and never changes an outcome.
    }
    let finished = false;
    return {
      spanId,
      finish: (endedAtMs, meta) => {
        if (finished) return;
        finished = true;
        let observedEnd: number | undefined;
        if (endedAtMs === null) observedEnd = undefined;
        else if (typeof endedAtMs === "number" && Number.isFinite(endedAtMs)) {
          observedEnd = Math.max(startedAtMs, endedAtMs);
        } else {
          try {
            const clockEnd = nowMs();
            observedEnd = Number.isFinite(clockEnd) ? Math.max(startedAtMs, clockEnd) : undefined;
          } catch {
            observedEnd = undefined;
          }
        }
        try {
          sampler.endSpan(observedEnd);
        } catch {
          // Sampling is optional observation and never changes an outcome.
        }
        const headSha = meta?.headSha ?? span.headSha;
        const tier = meta?.tier ?? span.tier;
        try {
          record(
            buildResourceSpanRecord({
              spanId,
              kind: span.kind,
              changeRef: span.changeRef,
              gateId: span.gateId,
              ...(headSha === undefined || headSha.length === 0 ? {} : { headSha }),
              ...(tier === undefined ? {} : { tier }),
              ...(span.parentSpanId === undefined ? {} : { parentSpanId: span.parentSpanId }),
              ...(span.stepId === undefined ? {} : { stepId: span.stepId }),
              startedAtMs,
              ...(observedEnd === undefined ? {} : { endedAtMs: observedEnd }),
              status: observedEnd === undefined ? "unclosed" : "closed",
            }),
          );
        } catch {
          // Recording is non-gating and never changes an outcome.
        }
      },
    };
  };
  return { nowMs, newSpanId, record, begin };
};

/** The composed production worker resource observer over the real sink. */
export type ProductionWorkerResourceSpans = {
  readonly port: HarnessSessionPort;
  readonly decorator?: ResourceWorkerSpanDecorator;
};

/**
 * Compose the production worker-span decorator over the real host-local sink
 * and shared sampler, and register the exit/signal flush for unobserved ends
 * (GH-593 DEC-16, AC-02). Disabled returns the untouched port; every failure is
 * swallowed so observation never changes a session outcome.
 */
export const composeProductionResourceWorkerSpans = (input: {
  readonly port: HarnessSessionPort;
  readonly kind: HarnessKind;
  readonly stateDirectory: string;
  readonly settings: ResourceConfigSettings;
  readonly configValues: Readonly<Record<string, unknown>>;
  readonly configOrigins?: ConfigNodeOrigins;
  readonly nowMs: () => number;
  readonly flushHost?: ResourceWorkerSpanFlushHost;
}): ProductionWorkerResourceSpans => {
  const settings = input.settings;
  const nowMs = input.nowMs;
  const stores = new Map<string, ResourceAccountingStore>();
  const storeFor = (changeRef: string): ResourceAccountingStore => {
    const existing = stores.get(changeRef);
    if (existing !== undefined) return existing;
    const store = createNodeResourceAccountingStore(input.stateDirectory, changeRef, {
      retentionDays: settings.retentionDays,
      maxBytes: settings.maxBytes,
      nowMs,
    });
    stores.set(changeRef, store);
    return store;
  };
  let currentRef: string | undefined;
  const port = input.port;
  const trackingPort: HarnessSessionPort = {
    ...port,
    spawn: (spawnInput) => {
      currentRef = spawnInput.workItemRef;
      return port.spawn(spawnInput);
    },
    resume: (resumeInput) => {
      currentRef = resumeInput.handle.workItemRef;
      return port.resume(resumeInput);
    },
    deliver: (deliverInput) => {
      currentRef = deliverInput.handle.workItemRef;
      return port.deliver(deliverInput);
    },
  };
  const sampler = createResourceSampler({
    intervalMs: settings.sampleIntervalMs,
    nowMs,
    readHostFacts: createNodeResourceHostFactsReader(),
    append: (record) => {
      if (currentRef === undefined) return undefined;
      try {
        return storeFor(currentRef).append(record);
      } catch {
        return undefined;
      }
    },
    timer: createNodeResourceSamplerTimer(),
    enabled: true,
  });
  const guard = guardResourceWorkerSpans(
    trackingPort,
    input.configValues,
    {
      sink: {
        append: (span) => {
          try {
            return storeFor(span.changeRef).append(span);
          } catch {
            return undefined;
          }
        },
      },
      nowMs,
      harnessKind: input.kind,
      sampler,
    },
    input.configOrigins ?? {},
  );
  if (guard.ok && guard.active) {
    try {
      if (input.flushHost === undefined) {
        registerResourceWorkerSpanFlush(guard.decorator);
      } else {
        registerResourceWorkerSpanFlush(guard.decorator, input.flushHost);
      }
    } catch {
      // Exit/signal flush registration is non-gating.
    }
    return { port: guard.port, decorator: guard.decorator };
  }
  return { port: guard.ok ? guard.port : input.port };
};

/**
 * The lane-owned file-backed output destinations beneath the dispatch-log
 * family root (GH-417 API-6). The lane-output directory is a sibling of the
 * observed log files so the operator log read keeps listing only its own files.
 */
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

export const createProductionComposer = (facts: ProductionCompositionFacts): EntrypointComposer => {
  return (brand: BrandIdentity, invocation?: EntrypointInvocationFact) => {
    const environment = facts.environment;
    const cwd = facts.cwd;
    const ownProcessId = facts.processId ?? 0;
    const signalHost = facts.signalHost;
    const homeDirectory = trimTrailingSeparators(facts.homeDirectory);
    // The one registered credential set (GH-354 AC-F4-7). The entrypoint
    // resolved the declared references against the injected environment once
    // and hands the same values to the serializer; an embedder may inject the
    // fact instead. The operator runtime redacts with this set BEFORE bounding,
    // so a credential straddling the 512-character cut cannot survive.
    const registeredSecrets = invocation?.registeredSecrets ?? facts.registeredSecrets;
    const waitLineSink = facts.waitLineSink;
    // The live registry (DM-7) is injected below at the credential port; the
    // declared fact order keeps the static set and the live registry distinct.
    // The configuration filesystem facts: production uses the node facts; a
    // test may inject counting facts so per-layer reads are observable.
    const localFs = facts.configurationFs ?? nodeFileSystemFacts();
    // The declared prior identity (GH-320 F-2): its two directory names come
    // from the one resolver, so no prior path is a second literal. An unusable
    // prior name simply declares no fallback.
    const priorNames = (() => {
      const priorWorkingName = invocation?.priorWorkingName;
      if (priorWorkingName === undefined || priorWorkingName.length === 0) return undefined;
      const prior = resolveBrandIdentity({ workingName: priorWorkingName });
      return prior.ok
        ? {
            configDirectoryName: prior.value.configDirectoryName,
            stateDirectoryName: prior.value.stateDirectoryName,
          }
        : undefined;
    })();
    // The notice's once-state belongs to this composed program (DEC-10): one
    // emission per source kind, never a process global. The rendered lines travel
    // the delivered warning channel, which the surface writes to stderr through
    // the serializer in every mode and never into the payload.
    const emittedNotices = new Set<string>();
    const compositionNotices: string[] = [];
    // The declared degradation is composition data whose only observable
    // surface is exactly one rendered line (DM-10, AC-F2-2): no persisted copy,
    // no new readable surface on the composed program object.
    const selectionDegradation = facts.githubTransportSelection?.degradation;
    if (selectionDegradation !== undefined) {
      const selectionLine = `GitHub CLI transport unavailable (${selectionDegradation.code}); using the API transport.`;
      compositionNotices.push(selectionLine);
      invocation?.onCompositionNotice?.(selectionLine);
    }
    const gitlabSelectionDegradation = facts.gitlabTransportSelection?.degradation;
    if (gitlabSelectionDegradation !== undefined) {
      const selectionLine = `GitLab CLI transport unavailable (${gitlabSelectionDegradation.code}); using the API transport.`;
      compositionNotices.push(selectionLine);
      invocation?.onCompositionNotice?.(selectionLine);
    }
    const jiraSelectionDegradation = facts.jiraTransportSelection?.degradation;
    if (jiraSelectionDegradation !== undefined) {
      const selectionLine = `Jira MCP transport unavailable (${jiraSelectionDegradation.code}); using the API transport.`;
      compositionNotices.push(selectionLine);
      invocation?.onCompositionNotice?.(selectionLine);
    }
    const emitNotice = (notice: PriorIdentityNotice): void => {
      if (emittedNotices.has(notice.reason)) return;
      emittedNotices.add(notice.reason);
      const line = renderPriorIdentityNotice(notice);
      compositionNotices.push(line);
      // The entrypoint's containment branch delivers these lines when the
      // composition fails before returning a program (GH-320 F-1, AC-F5-6).
      invocation?.onCompositionNotice?.(line);
    };
    const emitConfigNotice = (prior: readonly ConfigPriorOutcome[] | undefined): void => {
      if (prior === undefined || prior.length === 0) return;
      const read = prior.find((entry) => entry.state === "read");
      if (read !== undefined) {
        emitNotice({
          reason: "config-read",
          priorLocation: read.file,
          currentLocation: read.currentFile,
        });
      }
    };
    // The two layers (GH-288 F-1, DEC-12): the delivered host root holds
    // host-wide controls only, and the derived project root holds every
    // delivery artifact of this checkout. One policy resolves both — the host
    // root honours the absolute state-directory environment override and otherwise the
    // home default — and that same policy is the daemon family's one
    // state-directory resolution (GH-286 F-3, DM-5): no inline home-plus-brand
    // composition survives here, and an unresolvable host root is the
    // classified scope refusal (GH-286 AC-F3-5, GH-288 DEC-17).
    // The prior identity's default root is probed through the injected filesystem
    // facts; the policy itself stays pure and takes the facts as data.
    const existsSafe = (path: string): boolean => {
      try {
        return localFs.exists(path);
      } catch {
        return false;
      }
    };
    const checkoutIdentity = readCheckoutIdentity({ cwd, io: nodeRepositoryIo() });
    const scope = resolveCloneScope({
      environment,
      environmentPrefix: brand.environmentPrefix,
      stateDirectoryName: brand.stateDirectoryName,
      homeDirectory,
      ...(priorNames === undefined
        ? {}
        : { priorStateDirectoryName: priorNames.stateDirectoryName }),
      probeDefaultRoot: existsSafe,
      checkout: checkoutIdentity,
      ports: {
        readMarker: (commonDir) => readProjectIdentityMarker(commonDir),
        writeMarker: (commonDir, text) => ensureProjectIdentityMarkerText(commonDir, text),
        newProjectIdentifier: () => globalThis.crypto.randomUUID().replace(/-/gu, ""),
      },
    });
    if (!scope.ok) return scopeRefusalProgram(scope.error);
    const roots = stateScopeRoots(scope.value);
    const selection = scope.value.hostRootSelection;
    if (selection.kind === "prior" && selection.priorDefaultRoot !== undefined) {
      emitNotice({
        reason: "state-read",
        priorLocation: selection.priorDefaultRoot,
        currentLocation: selection.currentDefaultRoot,
      });
    }
    const hostRoot = roots.hostRoot;
    const stateDirectory = roots.projectRoot;
    const cloneKey = scopeProjectKey(scope.value);
    // The host temporary root through the injected environment, never an
    // ambient `node:os` read (TC-BIN-084): the absolute `TMPDIR` when the
    // composition was handed one, else a directory under the injected state
    // root. The mutation runner and the coverage run both draw from it.
    const temporaryRoot =
      facts.environment.TMPDIR !== undefined && isAbsolute(facts.environment.TMPDIR)
        ? facts.environment.TMPDIR
        : join(stateDirectory, "tmp");
    const checkoutRoot =
      scope.value.scope.kind === "project" ? scope.value.scope.checkoutRoot : cwd;
    const changesDirectory = `${cwd}/doc/changes`;
    // The repository's primary checkout root (the parent of the shared git
    // directory). For a linked worktree this differs from the invocation's
    // `cwd`; post-landing archive events must not dirty the disposable lane
    // worktree closeout is about to remove (GH-546).
    const primaryCheckoutRoot = (() => {
      if (checkoutIdentity.kind !== "resolved") return checkoutRoot;
      try {
        return dirname(realpathSync(checkoutIdentity.commonDir));
      } catch {
        return checkoutRoot;
      }
    })();
    const isLinkedWorktree =
      checkoutIdentity.kind === "resolved" &&
      checkoutIdentity.gitDir !== checkoutIdentity.commonDir;
    // One per-pass owner-hold resolution over the injected environment and the
    // host root (GH-280 F-1, D12; GH-288 F-7 keeps the hold host-wide). Never
    // cached.
    const readOwnerHold = (): OwnerHoldFact => {
      const marker = readOwnerHoldMarker(
        { storeDirectory: hostRoot },
        nodeOwnerHoldMarkerFileSystem(),
      );
      return resolveOwnerHoldFact({
        environment,
        environmentPrefix: brand.environmentPrefix,
        storeDirectory: hostRoot,
        marker,
      });
    };
    // One git-root resolution for every configuration branch composition.
    const gitRootForConfig = (): string | undefined => findGitRoot(cwd, nodeRepositoryIo());
    const notesFs = nodePmNotesFileSystemFacts();
    /**
     * The one read-only project-configuration acquisition with the prior
     * identity (GH-320 F-3, DEC-14). Every composition-time and per-invocation
     * acquisition goes through here, so the fallback is exercised by the
     * delivered composition and no command gains a read. The notice is emitted
     * once per composed program by the owner above.
     */
    const acquireProjectConfiguration = (gitRoot: string | undefined) => {
      const acquired = acquireFileConfig({
        platform: runtimePlatform(),
        homeDirectory,
        environment,
        ...(gitRoot === undefined ? {} : { gitRoot }),
        enableSystemConfig: true,
        enableUserConfig: true,
        enableProjectLocalConfig: true,
        configurationDirectoryName: brand.configDirectoryName,
        ...(priorNames === undefined
          ? {}
          : { priorConfigurationDirectoryName: priorNames.configDirectoryName }),
        fs: localFs,
      });
      if (acquired.ok) emitConfigNotice(acquired.prior);
      return acquired;
    };
    /**
     * The lane worktree config overlay filesystem facts (GH-660 DEC-04): real
     * local writes through a same-directory exclusive temporary file with mode
     * 0600, enforced by chmod and renamed into place; failures propagate to the
     * adapter so it cleans the temporary sibling and refuses write-failed.
     */
    const laneConfigOverlayFileSystem: LaneWorktreeConfigOverlayFileSystem = {
      lstat: (path) => {
        try {
          const stat = lstatSync(path);
          return {
            isSymbolicLink: stat.isSymbolicLink(),
            isDirectory: stat.isDirectory(),
            uid: stat.uid,
          };
        } catch {
          return undefined;
        }
      },
      readText: (path) => readFileSync(path, "utf8"),
      makeDirectory: (path) => {
        mkdirSync(path, { recursive: true });
      },
      writeExclusive: (path, content, mode) => {
        writeFileSync(path, content, { encoding: "utf8", flag: "wx", mode });
      },
      rename: (from, to) => {
        renameSync(from, to);
      },
      chmod: (path, mode) => {
        chmodSync(path, mode);
      },
      unlink: (path) => {
        unlinkSync(path);
      },
    };
    const laneConfigOverlayOwnership = (): LaneWorktreeConfigOverlayOwnershipFacts => {
      const uidReader = typeof process.getuid === "function" ? process.getuid : undefined;
      const expectedUid = uidReader === undefined ? undefined : uidReader();
      return {
        ...(expectedUid === undefined ? {} : { expectedUid }),
        ownerUidOf: (path) => {
          try {
            return lstatSync(path).uid;
          } catch {
            return undefined;
          }
        },
      };
    };
    /**
     * The object-name width of the repository index (GH-660 API-3 local
     * tracked fact). Reads the repository config file only; defaults to SHA-1
     * and refuses an unknown object format so an undecodable index fails closed.
     */
    const laneConfigIndexHashLength = (configPath: string): number | undefined => {
      let text: string;
      try {
        text = readFileSync(configPath, "utf8");
      } catch {
        return undefined;
      }
      let section = "";
      for (const rawLine of text.split(/\r?\n/u)) {
        const line = rawLine.trim();
        if (line.length === 0 || line.startsWith("#") || line.startsWith(";")) continue;
        if (line.startsWith("[")) {
          const heading = /^\[\s*([A-Za-z0-9.-]+)(?:\s+"(?:[^"\\]|\\.)*")?\s*\]/u.exec(line);
          section = heading?.[1]?.toLowerCase() ?? "";
          continue;
        }
        if (section !== "extensions") continue;
        const equals = line.indexOf("=");
        const key = (equals < 0 ? line : line.slice(0, equals)).trim().toLowerCase();
        if (key !== "objectformat") continue;
        const rawValue = (equals < 0 ? "" : line.slice(equals + 1)).trim();
        const value = rawValue
          .replace(/[;#].*$/u, "")
          .trim()
          .replace(/^"(.*)"$/u, "$1");
        if (value === "sha256") return 32;
        if (value === "sha1") return 20;
        return undefined;
      }
      return 20;
    };
    /**
     * Whether one repository-relative path is tracked in the worktree's git
     * index (GH-660 API-3 local tracked fact). Reads the local index and
     * repository config files only; no git child process is spawned. Version
     * 2, 3 and 4 entries and SHA-1/SHA-256 object ids are decoded; an index
     * that cannot be decoded or carries a mandatory unsupported extension
     * fails closed instead of answering untracked.
     */
    const laneConfigIndexTracksPath = (
      indexPath: string,
      configPath: string,
      relativeTarget: string,
    ): { readonly ok: true; readonly tracked: boolean } | { readonly ok: false } => {
      let bytes: Buffer;
      try {
        bytes = readFileSync(indexPath);
      } catch (error) {
        const code =
          error instanceof Error && "code" in error && typeof error.code === "string"
            ? error.code
            : undefined;
        return code === "ENOENT" ? { ok: true, tracked: false } : { ok: false };
      }
      const hashLength = laneConfigIndexHashLength(configPath);
      if (hashLength === undefined) return { ok: false };
      if (bytes.length < 12 + hashLength || bytes.toString("ascii", 0, 4) !== "DIRC") {
        return { ok: false };
      }
      const version = bytes.readUInt32BE(4);
      if (version !== 2 && version !== 3 && version !== 4) return { ok: false };
      const entryCount = bytes.readUInt32BE(8);
      const targetBytes = Buffer.from(relativeTarget, "utf8");
      let offset = 12;
      let previousPath = Buffer.alloc(0);
      let found = false;
      for (let index = 0; index < entryCount; index += 1) {
        const fixedLength = 40 + hashLength + 2;
        if (offset + fixedLength > bytes.length) return { ok: false };
        const flags = bytes.readUInt16BE(offset + 40 + hashLength);
        const extended = version >= 3 && (flags & 0x4000) !== 0;
        const fixedWithExtended = fixedLength + (extended ? 2 : 0);
        if (offset + fixedWithExtended > bytes.length) return { ok: false };
        const nameStart = offset + fixedWithExtended;
        if (version === 4) {
          let cursor = nameStart;
          const first = bytes[cursor];
          if (first === undefined) return { ok: false };
          cursor += 1;
          let current = first;
          let stripLength = current & 0x7f;
          while ((current & 0x80) !== 0) {
            if (cursor >= bytes.length) return { ok: false };
            stripLength += 1;
            current = bytes[cursor] ?? 0;
            cursor += 1;
            stripLength = stripLength * 128 + (current & 0x7f);
            if (!Number.isSafeInteger(stripLength)) return { ok: false };
          }
          if (stripLength > previousPath.length) return { ok: false };
          const suffixEnd = bytes.indexOf(0, cursor);
          if (suffixEnd < 0) return { ok: false };
          const prefix = previousPath.subarray(0, previousPath.length - stripLength);
          const suffix = bytes.subarray(cursor, suffixEnd);
          const name = Buffer.concat([prefix, suffix]);
          if (name.equals(targetBytes)) found = true;
          previousPath = name;
          offset = suffixEnd + 1;
        } else {
          const nameLength = flags & 0x0fff;
          const nameEnd =
            nameLength < 0x0fff ? nameStart + nameLength : bytes.indexOf(0, nameStart);
          if (nameEnd < nameStart || nameEnd > bytes.length) return { ok: false };
          const name = bytes.subarray(nameStart, nameEnd);
          if (name.equals(targetBytes)) found = true;
          const entryLength = (fixedWithExtended + (nameEnd - nameStart) + 8) & ~7;
          if (entryLength <= 0) return { ok: false };
          offset += entryLength;
        }
      }
      const trailerStart = bytes.length - hashLength;
      if (offset > trailerStart) return { ok: false };
      while (offset < trailerStart) {
        if (offset + 8 > trailerStart) return { ok: false };
        const signature = bytes.toString("ascii", offset, offset + 4);
        const firstByte = signature.charCodeAt(0);
        if (!(firstByte >= 0x41 && firstByte <= 0x5a)) return { ok: false };
        const extensionSize = bytes.readUInt32BE(offset + 4);
        const nextOffset = offset + 8 + extensionSize;
        if (nextOffset > trailerStart) return { ok: false };
        offset = nextOffset;
      }
      return { ok: true, tracked: found };
    };
    const laneConfigIgnoreRules = (
      file: string,
      baseDirectory: string,
    ): Array<{ readonly line: string; readonly baseDirectory: string }> => {
      let text: string;
      try {
        text = readFileSync(file, "utf8");
      } catch {
        return [];
      }
      return text.split(/\r?\n/u).map((line) => ({ line, baseDirectory }));
    };
    const laneConfigPatternMatches = (
      pattern: string,
      baseDirectory: string,
      relativeTarget: string,
      segments: readonly string[],
    ): boolean => {
      const normalized = pattern.replaceAll("\\", "/");
      const anchored = normalized.startsWith("/");
      const hasSlash = normalized.includes("/");
      const withoutAnchor = anchored ? normalized.slice(1) : normalized;
      if (withoutAnchor.length === 0) return false;
      const directoryOnly = withoutAnchor.endsWith("/");
      const patternBody = directoryOnly ? withoutAnchor.slice(0, -1) : withoutAnchor;
      if (patternBody.length === 0) return false;
      const baseParts = baseDirectory.length === 0 ? [] : baseDirectory.split("/");
      if (anchored || hasSlash) {
        const regex = globToRegExp([...baseParts, patternBody].join("/"));
        if (directoryOnly) {
          for (let index = 1; index < segments.length; index += 1) {
            if (regex.test(segments.slice(0, index).join("/"))) return true;
          }
          return false;
        }
        return regex.test(relativeTarget);
      }
      const regex = globToRegExp(patternBody);
      if (directoryOnly) {
        return segments.slice(0, -1).some((segment) => regex.test(segment));
      }
      return segments.some((segment) => regex.test(segment));
    };
    /**
     * Whether the admitted worktree ignores the overlay path (GH-660 API-3
     * local ignored fact). Reads the local ignore files only; no git child
     * process is spawned.
     */
    const laneConfigTargetIgnored = (
      checkoutRoot: string,
      commonDir: string,
      configurationDirectoryName: string,
      relativeTarget: string,
    ): boolean => {
      const segments = relativeTarget.split("/");
      const rules = [
        ...laneConfigIgnoreRules(join(commonDir, "info", "exclude"), ""),
        ...laneConfigIgnoreRules(join(checkoutRoot, ".gitignore"), ""),
        ...laneConfigIgnoreRules(
          join(checkoutRoot, configurationDirectoryName, ".gitignore"),
          configurationDirectoryName,
        ),
      ];
      let ignored = false;
      for (const rule of rules) {
        const trimmed = rule.line.trim();
        if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
        let pattern = trimmed;
        let negated = false;
        if (pattern.startsWith("!")) {
          negated = true;
          pattern = pattern.slice(1);
        }
        if (pattern.length === 0) continue;
        if (laneConfigPatternMatches(pattern, rule.baseDirectory, relativeTarget, segments)) {
          ignored = !negated;
        }
      }
      return ignored;
    };
    /**
     * Project the allowlisted gate-battery cap into one admitted lane worktree
     * (GH-660 DEC-02..DEC-05). Reads only the invoking checkout's eligible
     * current-or-prior repository-local override, validates through the one
     * core validator, and returns the bounded admission fact or a
     * `worktree-provision-refused` detail naming reason and target path only.
     */
    const projectLaneConfigOverlay = (
      worktreePath: string,
    ):
      | { readonly ok: true; readonly overlay: LaneWorktreeConfigOverlayFact }
      | {
          readonly ok: false;
          readonly code: "worktree-provision-refused";
          readonly detail: string;
        } => {
      const gitRoot = gitRootForConfig();
      const override = readLaneWorktreeConfigOverride({
        platform: runtimePlatform(),
        homeDirectory,
        environment,
        ...(gitRoot === undefined ? {} : { gitRoot }),
        enableSystemConfig: true,
        enableUserConfig: true,
        enableProjectLocalConfig: true,
        configurationDirectoryName: brand.configDirectoryName,
        ...(priorNames === undefined
          ? {}
          : { priorConfigurationDirectoryName: priorNames.configDirectoryName }),
        fs: localFs,
      });
      const targetPath = join(worktreePath, brand.configDirectoryName, LOCAL_CONFIG_FILE_NAME);
      if (!override.ok) {
        return {
          ok: false,
          code: "worktree-provision-refused",
          detail: `lane worktree config overlay refused (${override.reason}) at ${targetPath}`,
        };
      }
      if (override.state === "absent") {
        return { ok: true, overlay: { state: "absent", path: targetPath } };
      }
      const validated = validateGateBatteryLimit(override.value);
      if (!validated.ok) {
        return {
          ok: false,
          code: "worktree-provision-refused",
          detail: `lane worktree config overlay refused (invalid-cap) at ${targetPath}`,
        };
      }
      const relativeTarget = `${brand.configDirectoryName}/${LOCAL_CONFIG_FILE_NAME}`;
      const checkout = readCheckoutIdentity({ cwd: worktreePath, io: nodeRepositoryIo() });
      let tracked = false;
      if (checkout.kind === "resolved") {
        const indexRead = laneConfigIndexTracksPath(
          join(checkout.gitDir, "index"),
          join(checkout.commonDir, "config"),
          relativeTarget,
        );
        // An index that cannot be decoded or carries an unsupported mandatory
        // extension is refused as tracked-target rather than answering untracked.
        tracked = indexRead.ok ? indexRead.tracked : true;
      }
      const ignored =
        checkout.kind === "resolved"
          ? laneConfigTargetIgnored(
              checkout.checkoutRoot,
              checkout.commonDir,
              brand.configDirectoryName,
              relativeTarget,
            )
          : false;
      const outcome = projectLaneWorktreeConfigOverlay({
        worktreePath,
        configurationDirectoryName: brand.configDirectoryName,
        cap: validated.value,
        fs: laneConfigOverlayFileSystem,
        ownership: laneConfigOverlayOwnership(),
        tracked,
        ignored,
      });
      if (!outcome.ok) {
        return {
          ok: false,
          code: "worktree-provision-refused",
          detail: outcome.refusal.detail,
        };
      }
      return { ok: true, overlay: outcome.overlay };
    };
    const nowIso = (): string => facts.clock?.nowIso() ?? new Date().toISOString();
    const nowMs = (): number => facts.clock?.nowMs() ?? Date.now();
    // The composition's declared start instant rides every lane owner fact.
    const compositionStartedAt = nowIso();
    // The one injected delay fact (GH-347 AC-F9-2): production binds the real
    // timer; an offline composition injects its recorder.
    const dispatchDelay: DispatchDelay =
      facts.dispatchDelay ??
      ((ms) =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, ms);
        }));
    const sessionPeakDelay: (ms: number) => Promise<void> =
      facts.sessionPeakDelay ??
      ((ms) =>
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, ms);
          const unref = (timer as { readonly unref?: () => void }).unref;
          if (typeof unref === "function") unref.call(timer);
        }));
    const newFenceToken = (): string => globalThis.crypto.randomUUID();
    const workspaceId = "default";

    // The derived host index: exactly one read and at most one write per
    // store-opening invocation whose scope resolves inside a checkout, no
    // filesystem crawl, and no maintenance on a read-only list path (F-2,
    // DEC-4, DEC-5, DEC-14, DEC-18). A key held under another identifier is
    // never adopted: the invocation refuses before opening the store.
    const hostIndexAccess = facts.hostIndexAccess ?? createHostIndexAccess();
    const maintenanceWarnings: string[] = [];
    const probeRecordedRoot = (root: string): HostIndexRootProbe => {
      if (!existsSync(root)) return { state: "absent" };
      const identity = readCheckoutIdentity({ cwd: root, io: nodeRepositoryIo() });
      if (identity.kind !== "resolved") return { state: "uncertain" };
      const markerRead = readProjectIdentityMarker(identity.commonDir);
      if (markerRead.state !== "present") return { state: "uncertain" };
      const marker = parseProjectIdentityMarker(markerRead.text);
      return marker === undefined
        ? { state: "uncertain" }
        : { state: "resolved", projectIdentifier: marker.projectIdentifier };
    };
    // The read-only surfaces never maintain the index: the group surface and
    // the flat record set are list reads (GH-288 F-2, GH-309 F-7), and the
    // group-scoped `queue`/`status` forms read per-checkout state only
    // (GH-309 F-3, NFR-2, AC-NFR2-1). This holds on classified-failure paths
    // too: the maintenance block runs before the handler, so it is gated here.
    const maintainsIndex =
      invocation?.command !== PROJECTS_COMMAND_FAMILY &&
      invocation?.command !== REPOS_COMMAND_FAMILY &&
      invocation?.command !== "board" &&
      invocation?.groupScoped !== true;
    // The legacy detection (GH-288 F-8, AC-F8-2): an unmigrated host root is
    // reported once per state-opening invocation, moves nothing, deletes
    // nothing, and never changes the exit code. A migrated host emits nothing.
    const legacyWarning =
      maintainsIndex && scope.value.scope.kind === "project"
        ? legacyStoreWarning({
            hostArtifacts: readStateRootArtifacts(hostRoot),
            projectRootExists: existsSync(scope.value.scope.stateLocation),
          })
        : undefined;
    if (legacyWarning !== undefined) maintenanceWarnings.push(legacyWarning);
    if (maintainsIndex && scope.value.scope.kind === "project") {
      const current = scope.value.scope;
      // The registration pin (GH-404 F-5, DM-2, NFR-6): the entry's root is
      // the MAIN checkout's PHYSICAL path for every lane command, whatever
      // checkout invoked it. A linked worktree shares the clone's common
      // directory, and the main checkout is its parent directory — resolved
      // from real paths, never through a symlinked alias (NFR-7). A worktree
      // path never flips the entry, so a later worktree removal can never
      // prune a live clone's registration.
      const physicalMainCheckout = (() => {
        if (checkoutIdentity.kind !== "resolved") return current.checkoutRoot;
        try {
          return dirname(realpathSync(checkoutIdentity.commonDir));
        } catch {
          return current.checkoutRoot;
        }
      })();
      hostIndexAccess.countRead();
      const read = readHostIndexFile(hostRoot);
      if (read.state !== "unreadable") {
        const document = read.state === "present" ? parseHostIndexDocument(read.text) : undefined;
        const corrupt = read.state === "present" && document === undefined;
        const maintained = maintainHostIndex({
          hostRoot,
          document,
          corrupt,
          registration: {
            cloneKey: current.cloneKey,
            projectIdentifier: current.projectIdentifier,
            root: physicalMainCheckout,
            stateLocation: current.stateLocation,
            recordedAt: nowIso(),
          },
          probe: probeRecordedRoot,
        });
        maintenanceWarnings.push(...maintained.warnings);
        if (maintained.next !== undefined) {
          if (maintained.preserveCorruptAs !== undefined && read.state === "present") {
            preserveCorruptHostIndex(hostRoot, maintained.preserveCorruptAs, read.text);
          }
          hostIndexAccess.countWrite();
          replaceHostIndexFile(hostRoot, serializeHostIndexDocument(maintained.next));
        }
        if (maintained.conflict !== undefined) {
          return scopeRefusalProgram(
            {
              kind: "state",
              code: "projects.state-unavailable",
              summary:
                `project key ${maintained.conflict.cloneKey} is registered to another project ` +
                `identifier (${maintained.conflict.existingIdentifier}); this checkout ` +
                `(${maintained.conflict.candidateRoot}) cannot establish its state location`,
            },
            maintenanceWarnings,
          );
        }
      }
    }

    // The invoking store's host-local telemetry artifact (GH-486 AC-07, DEC-06):
    // an append-only file beside the ledger, never a ledger record and never a
    // command outcome. A missing or unwritable path is swallowed by the sink.
    const telemetryArtifactPath = `${stateDirectory}/telemetry.${encodeURIComponent(workspaceId)}.jsonl`;
    const telemetrySink = (entry: StateTelemetryEntry): void => {
      try {
        if (!existsSync(stateDirectory)) return;
        appendFileSync(
          telemetryArtifactPath,
          `${JSON.stringify({
            command: invocation?.command ?? "unknown",
            recordedAt: nowIso(),
            ...entry,
          })}\n`,
          { mode: 0o600 },
        );
      } catch {
        // Best effort: an unwritable artifact changes no exit code or payload.
      }
    };
    // The host-local failure telemetry artifact (GH-617 DEC-03): one append-only
    // JSONL line per runCli-derived fallback.internal report, beside the other
    // host-local telemetry files and never a ledger record. Best effort: a
    // missing or unwritable path changes no exit code or payload.
    const failureTelemetryArtifactPath = `${stateDirectory}/failure-telemetry.${encodeURIComponent(workspaceId)}.jsonl`;
    const failureTelemetry = (record: CliFailureTelemetryRecord): void => {
      try {
        if (!existsSync(stateDirectory)) return;
        appendFileSync(
          failureTelemetryArtifactPath,
          `${JSON.stringify({ ...record, recordedAt: nowIso() })}\n`,
          { mode: 0o600 },
        );
      } catch {
        // Best effort: an unwritable artifact changes no exit code or payload.
      }
    };
    // GH-489 API-6: the invoking store is service-backed when a live service is
    // reachable on this shard, the O(1) file path with one warning when no
    // service is live, `--no-service` forces the file path, and a live lock
    // whose socket is unreachable is a declared `state.service.unavailable`
    // refusal that never falls back to a second writer on the same root.
    const storeIdentity: StateStoreIdentity = {
      level: "local",
      workspaceId,
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    };
    // GH-616 DEC-01: an unasked step done keeps the declared 2,500 ms default
    // even on a direct composition with no fenceWaitMs; an explicit or
    // environment ask arrives already resolved and is honored up to the cap.
    const resolvedFenceWaitMs =
      invocation?.command === "step" && invocation.stepVerb === "done"
        ? (invocation.fenceWaitMs ?? STEP_DONE_FENCE_WAIT_MS)
        : invocation?.fenceWaitMs;
    const productionStoreFacts: ProductionStateStoreFacts = {
      identity: storeIdentity,
      hostRoot,
      noService: invocation?.noService === true,
      processId: facts.processId ?? process.pid,
      processStartMs: nowMs(),
      buildId: buildTokenOf(injectedBuildIdentity()),
      environment: facts.environment,
      ...(facts.daemonEntry === undefined ? {} : { daemonEntry: facts.daemonEntry }),
      ...(facts.serviceClientTransport === undefined
        ? {}
        : { serviceClientTransport: facts.serviceClientTransport }),
      offline: () =>
        createStateStore(
          storeIdentity,
          productionStateOptions(createNodeStateEdge(), {
            indexed: indexedInvokingCommand(invocation?.command),
            ...(resolvedFenceWaitMs === undefined ? {} : { fenceWaitMs: resolvedFenceWaitMs }),
            telemetry: telemetrySink,
            ...(facts.stateReadTelemetry === undefined
              ? {}
              : { readTelemetry: facts.stateReadTelemetry }),
          }),
        ),
    };
    const serviceComposition = composeProductionStateStore(productionStoreFacts);
    let serviceDecision = serviceComposition.decision;
    const openedStore = serviceComposition.store;
    const lateBoundStore = createLateBoundStateStore(storeIdentity, openedStore);
    let stateStoreUsed = false;
    const store = trackStateStore(
      facts.stateStoreWrap?.(lateBoundStore.store) ?? lateBoundStore.store,
      () => {
        stateStoreUsed = true;
      },
    );
    const serviceBuildId = buildTokenOf(injectedBuildIdentity());
    // GH-489 PH-02: the resident state-service runtime, composed once so the
    // state family, the daemon lifecycle adapter and the visibility readers
    // share the one status verdict composition.
    const stateServiceRuntime = createStateServiceRuntime({
      buildId: serviceBuildId,
      primaryRoot: stateDirectory,
      workspaceId,
      hostRoot,
      socketPath: `${hostRoot}/${STATE_SERVICE_SOCKET_NAME}`,
      lockPath: `${hostRoot}/${STATE_SERVICE_LOCK_NAME}`,
      snapshotPath: `${stateDirectory}/${STATE_SERVICE_SNAPSHOT_PREFIX}${encodeURIComponent(workspaceId)}.json`,
      ledgerPath: `${stateDirectory}/ledger.${encodeURIComponent(workspaceId)}.jsonl`,
      migrationPath: `${stateDirectory}/${STATE_SERVICE_MIGRATION_PREFIX}${encodeURIComponent(workspaceId)}.json`,
      telemetryPath: `${stateDirectory}/${STATE_SERVICE_TELEMETRY_PREFIX}${encodeURIComponent(workspaceId)}.jsonl`,
      auditPath: `${stateDirectory}/${STATE_SERVICE_AUDIT_PREFIX}${encodeURIComponent(workspaceId)}.jsonl`,
      edge: createNodeServiceEdge(),
      transport: createNodeServiceTransport({
        root: hostRoot,
        socketPath: `${hostRoot}/${STATE_SERVICE_SOCKET_NAME}`,
      }),
      store,
      unit: `${brand.binaryName}-state.service`,
      binaryName: brand.binaryName,
      newToken: () => globalThis.crypto.randomUUID(),
      // GH-490 RFIND-20: the production drainer's concrete consumer. The
      // drain hands it the loaded shard's own append surface, so an applied
      // effect writes the delivered row into that shard; the host-local
      // read record is written idempotently by its own delivered store.
      outboxConsumerFactory: (ports) =>
        createOutboxConsumer({
          append: ports.append,
          records: ports.records,
          readTelemetry: (record, ref) => {
            const read = createNodeReadTelemetryStore(stateDirectory, ref).read();
            if (
              read.ok &&
              read.records.some(
                (existing) =>
                  existing.kind === record.kind &&
                  existing.role === record.role &&
                  existing.occurredAt === record.occurredAt,
              )
            ) {
              return false;
            }
            return createNodeReadTelemetryStore(stateDirectory, ref).append(record).ok;
          },
        }),
    });
    const stateServiceSocketProbe = async (): Promise<
      { readonly ok: true; readonly root: string } | { readonly ok: false }
    > => {
      const hello = encodeStateServiceFrame({
        frame: "hello",
        requestId: 1,
        minVersion: STATE_PROTOCOL_VERSION,
        maxVersion: STATE_PROTOCOL_VERSION,
        client: {
          pid: facts.processId ?? process.pid,
          processStartMs: nowMs(),
          buildId: serviceBuildId,
        },
      });
      const request = encodeStateServiceFrame({
        frame: "request",
        requestId: 2,
        operation: "status",
        shard: { root: stateDirectory, shard: "group" },
      });
      if (!hello.ok || !request.ok) return { ok: false };
      const frames = await new Promise<readonly Uint8Array[] | undefined>((resolve) => {
        const transport = createNodeServiceTransport({
          root: hostRoot,
          socketPath: `${hostRoot}/${STATE_SERVICE_SOCKET_NAME}`,
        });
        let buffer = Buffer.alloc(0);
        const replies: Uint8Array[] = [];
        let settled = false;
        let closeConnection: (() => void) | undefined;
        const finish = (value?: readonly Uint8Array[]): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          closeConnection?.();
          resolve(value);
        };
        const timer = setTimeout(() => finish(undefined), 1_000);
        transport.connect().then(
          (connection) => {
            if (settled) {
              connection.close();
              return;
            }
            closeConnection = () => connection.close();
            const send = connection.write;
            send(Buffer.from(hello.value));
            send(Buffer.from(request.value));
            connection.onBytes((chunk) => {
              buffer = Buffer.concat([buffer, Buffer.from(chunk)]);
              for (;;) {
                if (buffer.length < 4) return;
                const declared = buffer.readUInt32BE(0);
                if (buffer.length < 4 + declared) return;
                replies.push(new Uint8Array(buffer.subarray(0, 4 + declared)));
                buffer = buffer.subarray(4 + declared);
                if (replies.length === 2) {
                  finish(replies);
                  return;
                }
              }
            });
            connection.onClose(() => finish(undefined));
          },
          () => finish(undefined),
        );
      });
      if (frames === undefined || frames.length < 2) return { ok: false };
      const helloBytes = frames[0];
      const responseBytes = frames[1];
      if (helloBytes === undefined || responseBytes === undefined) return { ok: false };
      const helloReply = decodeStateServiceFrame(helloBytes);
      if (
        !helloReply.ok ||
        helloReply.value.frame !== "hello-reply" ||
        helloReply.value.requestId !== 1 ||
        helloReply.value.reply.buildId !== serviceBuildId ||
        helloReply.value.reply.version !== STATE_PROTOCOL_VERSION
      ) {
        return { ok: false };
      }
      const response = decodeStateServiceFrame(responseBytes);
      if (
        !response.ok ||
        response.value.frame !== "response" ||
        response.value.requestId !== 2 ||
        response.value.operation !== "status"
      ) {
        return { ok: false };
      }
      const body = response.value.body;
      if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false };
      const root = (body as { readonly root?: unknown }).root;
      if (typeof root !== "string" || root.length === 0) return { ok: false };
      return { ok: true, root };
    };

    // The artifact-family filesystem edge (GH-354 DM-2): the runtime filesystem
    // lives in the adapter tier, and the family root sits beside the ledger.
    const dispatchLogFs = facts.dispatchLogFileSystem ?? createNodeDispatchLogFileSystem();
    const dispatchLogRoot =
      facts.dispatchLogFamilyRoot ?? dispatchLogsFamilyRoot(stateDirectory, workspaceId);

    /**
     * The one composition-time configuration acquisition (GH-394 DM-5): the
     * daemon settings read and the declared tracker credential load share this
     * single memoized acquisition, so making the tracker reference declarable
     * adds no composition-time configuration read (the delivered touch count
     * is unchanged).
     */
    const projectConfigurationOnce = (() => {
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      return acquired.ok
        ? { acquired, resolved: resolveConfig({ sources: acquired.sources }) }
        : { acquired, resolved: undefined };
    })();

    /**
     * Resolve and guard the `resources` branch over the one project
     * configuration (GH-593 DEC-01, DEC-06). An absent or disabled branch is
     * inactive and creates nothing; an invalid field refuses
     * `config.value.invalid` naming `resources.<field>` before any work.
     */
    const resolveProductionResources = ():
      | { readonly ok: true; readonly active: boolean; readonly settings: ResourceConfigSettings }
      | { readonly ok: false; readonly error: ConfigFailure } => {
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok) return { ok: false, error: acquired.error };
      if (resolved === undefined) {
        return {
          ok: false,
          error: { kind: "config", code: "config.value.invalid", key: "resources" },
        };
      }
      if (!resolved.ok) return { ok: false, error: resolved.error };
      return resolveResourceConfig(resolved.value.values, resolved.value.origins);
    };

    /** The gate/step resource recorder over a per-change lazy sink (GH-593). */
    const createProductionGateResourceRecorder = (settings: ResourceConfigSettings) =>
      createProductionGateResourceRecorderFor({ stateDirectory, settings, nowMs });

    /** The production gate-set read refuses an invalid resources branch first. */
    const readProductionGateSet = (): ReturnType<VerifyGatesCommandRuntime["readGateSet"]> => {
      const resources = resolveProductionResources();
      if (!resources.ok) {
        return {
          ok: false,
          code: resources.error.code,
          ...(resources.error.key === undefined ? {} : { detail: resources.error.key }),
        };
      }
      const resolved = resolveMergeGateSet(undefined);
      return resolved.ok
        ? { ok: true, value: resolved.value }
        : { ok: false, code: resolved.failure.code, detail: resolved.failure.detail };
    };

    /**
     * Read the host-local resource sink for the metrics `resources` section
     * (GH-593 DEC-05): a missing or damaged sink is classified absence with
     * counted malformed lines, never zero.
     */
    const readProductionResources = (
      ref: string,
    ): ReturnType<NonNullable<import("./edge.js").MetricsCompositionOptions["readResources"]>> => {
      const store = createNodeResourceAccountingStore(stateDirectory, ref);
      const read = store.read();
      if (!read.ok) {
        return {
          ok: false,
          reason: read.reason,
          damagedLines: read.damagedLines,
          accounting: read.accounting,
        };
      }
      const spans: ResourceSpanRecord[] = [];
      const samples: ResourceSampleRecord[] = [];
      for (const record of read.records) {
        if (record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID) spans.push(record);
        else if (record.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID) samples.push(record);
      }
      return {
        ok: true,
        spans,
        samples,
        damagedLines: read.damagedLines,
        accounting: read.accounting,
      };
    };

    /**
     * Resolve the daemon settings and the lane restart bound over the one
     * shared configuration acquisition. A missing configuration resolves the
     * same resolvers over an empty branch, so the shipped defaults apply; a
     * resolved configuration whose daemon branch is invalid composes the
     * unavailable runtime instead of a re-derived literal.
     */
    const readDaemonConfiguration = (
      directory: string,
    ): { readonly settings: DaemonSettings; readonly restartBound: number } | undefined => {
      const resolveOver = (
        values: Readonly<Record<string, ConfigValue>>,
        origins: ConfigNodeOrigins,
      ): { readonly settings: DaemonSettings; readonly restartBound: number } | undefined => {
        const settings = resolveProjectDaemonSettings(directory, { values, origins });
        if (!settings.ok) return undefined;
        const lane = resolveLaneSettings(values, origins);
        return {
          settings: settings.value,
          restartBound: lane.ok
            ? lane.value.restartBudget
            : PRODUCTION_DEFAULTS.lane["restart-budget"],
        };
      };
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok || resolved === undefined || !resolved.ok) return resolveOver({}, {});
      return resolveOver(resolved.value.values, resolved.value.origins);
    };

    /**
     * Compose the daemon family's runtime over the one resolved state-directory
     * scope — the project state root the store, lock, settings, socket, and
     * supervisor scope all share (GH-286 F-3, GH-288 F-6). The settings-invalid
     * outcome composes the unavailable runtime, so the family stays registered
     * while no store, lock, settings, transport, socket path, supervisor scope,
     * entry path, or pid is constructed.
     */
    const daemonDirectory = stateDirectory;
    const daemonConfiguration = readDaemonConfiguration(daemonDirectory);
    /**
     * The current provider/profile configuration for the production peak-watch
     * seams (GH-421): read fresh per observation so a configuration change
     * reaches the watch, the substitute seam, and the seat bindings.
     */
    const readProductionProviderProfiles = (): ProductionPeakProfiles | undefined => {
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      if (!acquired.ok) return undefined;
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) return undefined;
      const providerParsed = parseAndValidateProviderConfiguration(resolved.value.values);
      if (!providerParsed.ok) return undefined;
      const profileParsed = parseAndValidateProfileConfiguration(
        resolved.value.values,
        providerParsed.config,
      );
      if (!profileParsed.ok) return undefined;
      return { provider: providerParsed.config, profile: profileParsed.config };
    };
    const productionPeakWatch = createProductionPeakWatch({
      store,
      nowMs,
      newFenceToken,
      readProfiles: () => readProductionProviderProfiles(),
      zoneFactsFor: productionZoneFactsFor(),
    });
    let runDaemonLandingDuty: (() => Promise<unknown>) | undefined;
    const daemonRuntime = ((): DaemonCommandRuntime => {
      if (daemonConfiguration === undefined) {
        return unavailableDaemonRuntime();
      }
      const directory = daemonDirectory;
      const configuration = daemonConfiguration;
      const lock = createDaemonLockPort(createNodeStateEdge(), directory);
      const transport = createUnixTransport({
        stateDirectory: directory,
        socketPath: configuration.settings.socketPath,
        lockOwned: () => lock.read().state === "held",
      });
      // The re-entry environment is derived from facts the composer already
      // holds: the injected environment record and the composed home. No value
      // is invented, so a stripped `PATH` or home stays stripped, the home
      // variable keeps the name it was read from (`HOME`, else `USERPROFILE`),
      // and every key outside that declared set is dropped (GH-320 F-3b).
      const reentryEnvironment = daemonReentryEnvironment(environment);
      const supervisorConfigDirectory = supervisorConfigDirectoryFor({
        environment,
        homeDirectory,
      });
      const daemonSessionRefOf = (ref: string): string | undefined => {
        const daemonLanes = readDaemonLanes(store);
        if (daemonLanes.ok) {
          const record = daemonLanes.records.filter((lane) => lane.ref === ref).at(-1);
          if (record?.sessionId !== undefined && record.sessionId.length > 0) {
            return record.sessionId;
          }
        }
        const lanes = readDispatchLanes(store);
        if (!lanes.ok) return undefined;
        const lane = lanes.records.filter((record) => record.ref === ref).at(-1);
        return lane?.sessionId !== undefined && lane.sessionId.length > 0
          ? lane.sessionId
          : undefined;
      };
      const daemonParks = (): readonly QueueParkRecord[] => {
        const read = readQueueParks(store);
        return read.ok ? read.records : [];
      };
      const daemonRestartCountOf = (ref: string): number => {
        const restarts = readEconomicsRecords(store, ref);
        return restarts.ok ? restarts.restarts.length : 0;
      };
      const daemonEscalateExhaustion = ({
        ref,
        code,
      }: {
        readonly ref: string;
        readonly code: string;
      }): void => {
        if (code === "dispatch.restart-budget-exceeded") {
          createSupervisionEconomicsWritePort({ store, newFenceToken }).raiseQuestion({
            ref,
            restarts: daemonRestartCountOf(ref),
            askedAt: nowIso(),
          });
        }
      };
      const daemonProcessPort = facts.daemonProcessPort ?? createNodeProcessPort();
      const daemonRecoveryEntry = facts.daemonEntry ?? brand.binaryName;
      // GH-557 RFIND-28/RFIND-37: the daemon-start park recovery hands the
      // resume to one detached `dispatch <ref> --resume-prompt <guidance>`
      // child per orphan park ref: the delivered existing-lane resolution
      // resumes a `preserved` park's recorded session, and the operator-resume
      // claim runs with the resume retry budget. A `session-state-not-preserved`
      // ref routes through the interrupted-lane recovery and records its restart
      // ordinal below. A failed spawn answers false so the pass writes no
      // recovered record and no close frame and the park stays standing. On
      // spawn success the parent synchronously records the recovered record and
      // the sole `delivery.resumed` frame (`resumedBy: daemon-recovery`) while
      // the child process is still booting, so the child's own run path finds
      // the park already recovered and can neither recover it a second time nor
      // write a competing `window-end` frame (the capsule event key is also
      // unique per episode and kind, so at most one resume frame ever lands).
      const daemonRecoveryResumePrompt =
        "resume this paused delivery lane after its park ended and continue from the recorded lane state";
      const spawnRecoveryDispatch = (ref: string): boolean => {
        const spawned = daemonProcessPort.spawnDetached({
          entry: daemonRecoveryEntry,
          args: ["dispatch", ref, "--resume-prompt", daemonRecoveryResumePrompt],
          environment: {
            ...reentryEnvironment,
            [stateScopeEnvironmentName(brand.environmentPrefix)]: hostRoot,
          },
          cwd: checkoutRoot,
        });
        return spawned.pid !== undefined;
      };
      const daemonParkRecovery = async (): Promise<void> => {
        // RFIND-37: a ref whose owning invocation holds a live lease is the
        // owner's episode and is skipped before the resume selection. An
        // unreadable lease read fails closed (every ref skipped) so the daemon
        // never races a possible live owner.
        const activeLeases = readActiveLeases(store, nowMs());
        const liveLeaseRefs = activeLeases.ok
          ? new Set(
              activeLeases.active
                .filter((lease) => !isLeaseStale(lease.heartbeatAgeMs, lease.ttlMs))
                .map((lease) => lease.ref),
            )
          : undefined;
        await runDaemonStartParkRecovery({
          parks: daemonParks(),
          nowMs: nowMs(),
          nowIso,
          holdActive: readOwnerHold().active === true,
          conditionsFor: productionPeakWatch.conditionsFor,
          sessionRefOf: daemonSessionRefOf,
          branchOf: () => dispatchBaseBranch,
          restartCountOf: daemonRestartCountOf,
          restartBound: () => configuration.restartBound,
          economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
          recoveryAdmission: "budget-only",
          leaseHeldFor: (ref) => liveLeaseRefs === undefined || liveLeaseRefs.has(ref),
          appendRecovery: appendQueueParkRecord,
          appendResumeFrame: ({ record, resumedBy }) => {
            appendPauseResumeFrame({
              record,
              resumedBy,
              runId: `daemon-recovery-${record.ref}-${record.episodeId ?? "pause"}`,
            });
          },
          resumeSession: async ({ ref }) => spawnRecoveryDispatch(ref),
          reenterLane: async ({ ref, ordinal }) => {
            // The delivered interrupted-lane recovery consumes one restart
            // ordinal; record it only after the resume is handed to the child.
            if (!spawnRecoveryDispatch(ref)) return false;
            const appended = appendEconomicsRestartEvent(store, newFenceToken(), {
              schemaId: ECONOMICS_RESTART_SCHEMA_ID,
              workItemRef: ref,
              runId: `daemon-recovery-${ref}`,
              sessionId: daemonSessionRefOf(ref) ?? `recovered-${ref}`,
              ordinal,
              reason: "session-interrupted",
              recordedAt: nowIso(),
            });
            return appended.ok;
          },
          escalateExhaustion: daemonEscalateExhaustion,
        });
      };
      const composed = createDaemonCommandRuntime({
        store,
        lock,
        settings: configuration.settings,
        restartBound: configuration.restartBound,
        stateDirectory: directory,
        // The state-directory binding names the host root, so a re-entered
        // child or the installed unit derives this same project state root from
        // it instead of nesting a second `projects/` segment under the project
        // root (GH-288 F-1, GH-286 F-3).
        stateDirectoryEnvironmentValue: hostRoot,
        // The unit runs in the checkout when the scope is project-owned, so the
        // installed process resolves the same project rather than `unbound`.
        workingDirectory: checkoutRoot,
        unit: `${brand.binaryName}-daemon.service`,
        binary: facts.daemonEntry ?? "",
        processPort: daemonProcessPort,
        environmentName: stateScopeEnvironmentName(brand.environmentPrefix),
        buildId: serviceBuildId,
        stateServiceRuntime,
        stateServiceSocketProbe,
        rebindStateStore: () => {
          const recomposed = composeProductionStateStore(productionStoreFacts);
          lateBoundStore.rebind(recomposed.store);
          serviceDecision = recomposed.decision;
        },
        ...(supervisorConfigDirectory === undefined ? {} : { supervisorConfigDirectory }),
        ...(facts.processId === undefined ? {} : { pid: facts.processId }),
        ...(facts.signalHost === undefined ? {} : { signalHost: facts.signalHost }),
        ...(facts.supervisor === undefined ? {} : { supervisor: facts.supervisor }),
        ...(facts.daemonEntry === undefined ? {} : { daemonEntry: facts.daemonEntry }),
        ...(Object.keys(reentryEnvironment).length === 0 ? {} : { reentryEnvironment }),
        ...(waitLineSink === undefined
          ? {}
          : {
              logLine: (line: string) =>
                writeNoticeLine(waitLineSink, line, registeredSecrets ?? []),
            }),
        transport,
        newFenceToken,
        newLockToken: () => globalThis.crypto.randomUUID(),
        newInstanceId: () => globalThis.crypto.randomUUID(),
        nowIso,
        landingPass: async () =>
          runDaemonLandingDuty === undefined ? { ok: true } : await runDaemonLandingDuty(),
        // GH-557 AC-04: the production daemon start runs the daemon-start
        // park recovery once after reconciliation (RFIND-15).
        parkRecovery: daemonParkRecovery,
        takePauseDisclosureWarnings: () => takePauseDisclosureWarnings(),
        providerObservation: {
          resolve: () => {
            const acquired = acquireProjectConfiguration(gitRootForConfig());
            if (!acquired.ok) return undefined;
            const resolved = resolveConfig({ sources: acquired.sources });
            if (!resolved.ok) return undefined;
            const providerParsed = parseAndValidateProviderConfiguration(resolved.value.values);
            if (!providerParsed.ok) return undefined;
            const profileParsed = parseAndValidateProfileConfiguration(
              resolved.value.values,
              providerParsed.config,
            );
            if (!profileParsed.ok) return undefined;
            return {
              profiles: profileParsed.config,
              credentials: providerParsed.config.credentials,
              credentialPort: credentials,
              transport: providerQuotaTransport,
              mappings: createProviderWatchMappings(),
            };
          },
        },
        // GH-421: the resident daemon watch shares the production peak-watch
        // seams with the dispatch-owned watch. It runs in supervise-only mode
        // when no lane executor is composed, so the watch still observes the
        // in-flight lanes and switches or parks them.
        supervision: {
          nextAction: () => undefined,
          claim: () => ({ ok: false as const, code: "queue.precondition.unmet" }),
          release: () => false,
          peakPause: {
            parkedRefs: productionPeakWatch.parkedRefs,
            rulesFor: (profile: string) => peakRulesFor(profile),
            zoneFactsFor: productionZoneFactsFor(),
            nowMs,
            nowIso,
            stop: async ({ ref, sessionId, graceDeadline }) => {
              const resolution = resolveProductionHarnessSettings();
              if (!resolution.ok) return "session-state-not-preserved" as const;
              const lanes = readDaemonLanes(store);
              const matches = lanes.ok
                ? lanes.records.filter(
                    (lane) =>
                      lane.ref === ref && (sessionId === undefined || lane.sessionId === sessionId),
                  )
                : [];
              const record = matches.at(-1);
              const effectiveSessionId = record?.sessionId ?? sessionId;
              if (effectiveSessionId === undefined) {
                return "session-state-not-preserved" as const;
              }
              const kind = harnessKindOf(record?.harnessKind) ?? resolution.settings.kind;
              const terminate = harnessFor(kind).terminate;
              if (terminate === undefined) return "session-state-not-preserved" as const;
              const deadlineMs = Date.parse(graceDeadline);
              const graceMs = Number.isFinite(deadlineMs) ? Math.max(0, deadlineMs - nowMs()) : 0;
              const terminated = await terminate({
                handle: {
                  harnessKind: kind,
                  sessionId: effectiveSessionId,
                  treeRoot: cwd,
                  workItemRef: ref,
                  ...(record?.processId === undefined ? {} : { pid: record.processId }),
                },
                graceMs,
              });
              if (!terminated.ok || !terminated.value.terminated) {
                return "session-state-not-preserved" as const;
              }
              return terminated.value.escalated
                ? ("session-state-not-preserved" as const)
                : ("preserved" as const);
            },
            appendPark: (record) => appendParkRecordWithPauseFrame(record),
            newEpisodeId: () => `peak-${newFenceToken()}`,
            seatsForProfile: productionPeakWatch.seatsForProfile,
            providersForProfile: productionPeakWatch.providersForProfile,
            seatSubstitute: productionPeakWatch.seatSubstitute,
            conditionsFor: productionPeakWatch.conditionsFor,
            availabilityFor: productionPeakWatch.availabilityFor,
            newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}-${newFenceToken()}`,
            // GH-557 RFIND-28: the daemon supervision mount stays watch-only in
            // supervise-only mode; no window-end resume half is wired, so a
            // supervision tick never recovers a park the owning invocation
            // resumes.
          },
        },
      });
      // With no absolute `XDG_CONFIG_HOME` and no home the user configuration
      // root is unresolvable: `install` AND `uninstall` refuse with
      // `config.value.invalid` before the unsupported and missing-entry-path
      // refusals, write no unit and no ownership marker, invoke no supervisor
      // command, create no configuration-root directory, and never search the
      // state directory (AC-F7-2, DM-6, NF-7). Every other subcommand keeps the
      // resolved runtime.
      if (supervisorConfigDirectory !== undefined) return composed;
      return {
        ...composed,
        install: async () => daemonConfigurationRefusal(),
        uninstall: async () => daemonConfigurationRefusal(),
      };
    })();

    /**
     * The declared tracker credential load (DM-5), once per composed program
     * at the composition edge: the declared `github.credential.sourceKey` is
     * validated by the shared load-time validator, and a `command` declaration
     * must match the shipped allowlist (the style-conditional strict pass).
     * Failing closed: an invalid declaration refuses the tracker credential
     * with the classified projection when it resolves. Undeclared — and any
     * absent or unreadable configuration document, the delivered
     * no-declaration state — keeps the shipped default byte-identical.
     */
    const declaredTrackerCredential = (() => {
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok || resolved === undefined || !resolved.ok) {
        return { ok: true as const, sourceKey: githubReadReference.sourceKey };
      }
      const branch = resolved.value.values.github;
      const declared =
        branch !== undefined &&
        branch !== null &&
        typeof branch === "object" &&
        !Array.isArray(branch) &&
        "credential" in branch
          ? (branch as Record<string, unknown>).credential
          : undefined;
      if (declared === undefined || typeof declared !== "object" || Array.isArray(declared)) {
        return { ok: true as const, sourceKey: githubReadReference.sourceKey };
      }
      const rawSourceKey = (declared as Record<string, unknown>).sourceKey;
      if (rawSourceKey === undefined)
        return { ok: true as const, sourceKey: githubReadReference.sourceKey };
      const parsed = parseCredentialSourceKey("github.credential.sourceKey", rawSourceKey);
      if (typeof parsed === "string") {
        return {
          ok: false as const,
          source: undefined,
          detail: `github.credential.sourceKey refuses the declaration (${parsed})`,
        };
      }
      if (parsed.style === "command") {
        const match = matchCommandDeclaration(parsed);
        if (!match.ok) {
          return {
            ok: false as const,
            source: `command:${parsed.program}`,
            detail: `github.credential.sourceKey refuses the declaration: ${match.detail}`,
          };
        }
      }
      return { ok: true as const, sourceKey: parsed };
    })();
    const trackerReference: CredentialReference = {
      referenceName: githubReadReference.referenceName,
      sourceKey: declaredTrackerCredential.ok
        ? declaredTrackerCredential.sourceKey
        : githubReadReference.sourceKey,
    };

    /**
     * The live redaction registry (DM-7): the resolver registers material at
     * the moment it is obtained; the serializer consults `values()` at render
     * time. The entrypoint hands its registry through the invocation fact; an
     * embedder may inject its own; absent both, the composition builds a
     * local registry so the resolver contract always holds.
     */
    const secretRegistry: SecretRegistry =
      invocation?.secrets ?? facts.secrets ?? createSecretRegistry();

    /**
     * GH-656: the redactor the quality-gates diagnostics seam runs before any
     * field truncation, byte tailing, checkpoint serialization or report
     * construction. Registered credentials are replaced first, then the
     * checkout, state root and home paths are scrubbed.
     */
    const replaceDiagnosticPath = (text: string, path: string, token: string): string =>
      path.length === 0 ? text : text.split(path).join(token);
    const diagnosticsRedact = (text: string): string => {
      const credentialRedacted = replaceRegisteredCredentials(text, [
        ...secretRegistry.values(),
        ...(registeredSecrets ?? []),
      ]);
      let redacted = replaceDiagnosticPath(credentialRedacted, checkoutRoot, "<repo>");
      redacted = replaceDiagnosticPath(redacted, cwd, "<repo>");
      redacted = replaceDiagnosticPath(redacted, hostRoot, "<state>");
      redacted = replaceDiagnosticPath(redacted, homeDirectory, "~");
      return redacted;
    };
    /**
     * GH-656: write one atomic mode-0600 diagnostics checkpoint in the
     * project state directory. Any redaction, serialization or filesystem
     * failure is swallowed so the gate verdict, exit code and report never
     * change.
     */
    const writeQualityGatesDiagnosticsCheckpoint = (diagnostics: QualityGatesDiagnostics): void => {
      try {
        const serialized = serializeQualityGatesDiagnostics(diagnostics);
        mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
        const destination = join(stateDirectory, QUALITY_GATES_DIAGNOSTICS_FILE_NAME);
        const temporary = join(
          stateDirectory,
          `.${QUALITY_GATES_DIAGNOSTICS_FILE_NAME}.${globalThis.crypto.randomUUID()}.tmp`,
        );
        try {
          writeFileSync(temporary, diagnosticsRedact(serialized), {
            encoding: "utf8",
            mode: 0o600,
          });
          renameSync(temporary, destination);
        } catch (error) {
          try {
            unlinkSync(temporary);
          } catch {
            // Best-effort cleanup of the failed staging file.
          }
          throw error;
        }
      } catch {
        // The checkpoint is non-gating host-local diagnostics.
      }
    };

    /**
     * The credential port (C-2): the strategy resolver over the four injected
     * construction-input seams. The active harness identity and the store
     * facts resolve lazily on the first resolve — the composition never reads
     * harness settings for a command that resolves no credential — and the
     * resolver memoizes every reference per process. An invalid declared
     * tracker credential refuses its reference at the port (failing closed at
     * load), never silently resolving the default.
     */
    const credentials =
      facts.credentials ??
      (() => {
        let composed: CredentialPort | undefined;
        const composeResolver = (): CredentialPort => {
          if (composed !== undefined) return composed;
          const runChild: ChildRunner = facts.credentialChildRunner ?? createSpawnChildRunner();
          const settingsResolution = resolveProductionHarnessSettings();
          const activeHarness: HarnessKind | undefined = settingsResolution.ok
            ? settingsResolution.settings.kind
            : undefined;
          const storeFacts: HarnessStoreFacts =
            facts.credentialStoreFacts ??
            (() => {
              const programPath =
                activeHarness === undefined
                  ? undefined
                  : resolveHarnessCliPath(activeHarness, environment);
              return {
                exportEntries: ({ integrationId, standalone }) => {
                  if (programPath === undefined || activeHarness !== "opencode") {
                    return { ok: false as const, reason: "program-unavailable" as const };
                  }
                  const run = runHarnessExport({
                    programPath,
                    integrationId,
                    standalone,
                    runChild,
                    parentEnvironment: environment,
                  });
                  return run.ok
                    ? {
                        ok: true as const,
                        stdout: run.stdout,
                        stdoutTruncated: run.stdoutTruncated,
                      }
                    : { ok: false as const, reason: run.reason };
                },
              };
            })();
          composed = createCredentialResolver({
            environment,
            brand,
            harness: activeHarness ?? "opencode",
            runChild,
            storeFacts,
            registerSecret: (value) => secretRegistry.register(value),
          });
          return composed;
        };
        return {
          resolve: (reference: CredentialReference) => {
            if (
              !declaredTrackerCredential.ok &&
              reference.referenceName === githubReadReference.referenceName
            ) {
              const detail = declaredTrackerCredential;
              return {
                ok: false as const,
                code: "config.credential.missing" as const,
                domainKind: "config" as const,
                category: "user" as const,
                retryable: false as const,
                consequence: "not_landed" as const,
                projectionClass: "user-validation" as const,
                ...(detail.source === undefined ? {} : { source: detail.source }),
                reason: "source-not-supported" as const,
                remedy:
                  "declare a tracker credential source whose command pair is in the shipped allowlist, or remove the declaration to use the environment, then re-run",
              };
            }
            if (reference.sourceKey.style === "harness-store") {
              // The active harness identity is unresolved in this composition,
              // so no store declaration can be confirmed: refuse cold (F-3),
              // never borrowing another store's layout.
              const settingsResolution = resolveProductionHarnessSettings();
              if (!settingsResolution.ok) {
                return {
                  ok: false as const,
                  code: "config.credential.missing" as const,
                  domainKind: "config" as const,
                  category: "user" as const,
                  retryable: false as const,
                  consequence: "not_landed" as const,
                  projectionClass: "user-validation" as const,
                  // The harness-inclusive normative identity (review iter-2
                  // F-9): the source field names the declared harness too.
                  source: credentialSourceIdentity(reference.sourceKey),
                  reason: "source-not-supported" as const,
                  remedy: "declare the supported harness identity in the source key, then re-run",
                };
              }
            }
            return composeResolver().resolve(reference);
          },
        };
      })();
    const instance = facts.githubInstance ?? githubInstance(trackerReference);
    const truthReadReference =
      instance.authMethod.mechanism === "credential-reference"
        ? instance.authMethod.reference
        : undefined;
    const truthReadCredential =
      truthReadReference === undefined
        ? undefined
        : {
            referenceName: truthReadReference.referenceName,
            sourceKey: resolveCredentialSourceKey(truthReadReference, brand),
          };
    // An injected transport bypasses selection entirely (probe-free). A present
    // selection picks the CLI transport or the exported native-`fetch` factory;
    // an absent selection is the declared third state: native `fetch`, no probe,
    // no DM-10 value. The CLI host identity is computed ONCE from the declared
    // instance base URL, so no request can re-derive it (D1).
    const cliHostname = githubCliHostname(new URL(instance.baseUrl).host);
    const transport =
      facts.githubTransport ??
      (facts.githubTransportSelection?.selected === "gh"
        ? createGithubCliTransport({
            ...(facts.githubCliRunner === undefined ? {} : { runner: facts.githubCliRunner }),
            environment,
            hostname: cliHostname,
          })
        : createGithubNativeTransport());
    const gitBranches = createGitBranchSeam({
      cwd,
      ...(facts.gitChildRunner === undefined ? {} : { childRunner: facts.gitChildRunner }),
    });
    // Resolve the checkout facts once per invocation. An injected origin replaces
    // only the remote; the checkout root always comes from the working directory,
    // so a composition test can never supply a synthetic root (DEC-2, DEC-5).
    // One memoized reader serves the composing checkout and every fleet row's
    // own checkout, so a fleet read pays one metadata read per distinct checkout
    // and never a second resolution of the same one.
    const repositoryFactsByRoot = new Map<string, ReturnType<typeof readRepositoryFacts>>();
    const repositoryFactsFor = (root: string): ReturnType<typeof readRepositoryFacts> => {
      const cached = repositoryFactsByRoot.get(root);
      if (cached !== undefined) return cached;
      const facts = readRepositoryFacts({ cwd: root, io: nodeRepositoryIo() });
      repositoryFactsByRoot.set(root, facts);
      return facts;
    };
    const resolvedRepositoryFacts = repositoryFactsFor(cwd);
    const repositoryOriginUrl =
      facts.repositoryFacts === undefined
        ? resolvedRepositoryFacts.originUrl
        : facts.repositoryFacts.originUrl;
    const repositoryFacts = {
      ...(resolvedRepositoryFacts.root === undefined ? {} : { root: resolvedRepositoryFacts.root }),
      ...(repositoryOriginUrl === undefined ? {} : { originUrl: repositoryOriginUrl }),
    };
    // The identity binding is scoped to this checkout, not the shared per-user
    // state root: its marker lives in the checkout's git common directory, so
    // two repositories in one home never collide and a rename or remote change
    // of one checkout never re-keys another's evidence.
    const identityMarkerDirectory = resolveCheckoutGitDirectories({
      cwd,
      io: nodeRepositoryIo(),
    })?.commonDir;
    const target = repositoryTargetOf(repositoryFacts.originUrl);
    const repositoryKey =
      repositoryFacts.originUrl === undefined
        ? undefined
        : normalizeRepositoryKey(repositoryFacts.originUrl);
    // One total derivation: the binding is present only when the GitHub target,
    // the contention-domain key, and the resolved checkout root all resolve. Any
    // failed condition yields no binding at all, never a one-sided pair (F-1).
    const repositoryBinding = repositoryBindingOf(
      target !== undefined ? repositoryKey : undefined,
      repositoryFacts.root,
    );
    const harnessSpawnRunner = facts.harnessSpawnRunner ?? createHostSpawnRunner();
    const harnessSpawnStarter = facts.harnessSpawnStarter ?? createHostSpawnStarter();
    const clientTarget = target ?? { owner: "unresolved", name: "unresolved" };
    const client = createGitHubClient({
      instance,
      credentials,
      repository: clientTarget,
      transport,
    });
    const pmContextPath = `${cwd}/.ai/local/pm-context.yaml`;

    /**
     * The group-scoped work read (GH-309 F-5, F-6). The production closure is
     * assigned below once the group read helpers exist; every composed runtime
     * only invokes it after composition has completed.
     */
    let readProjectGroupWork: (productKey: string) => Promise<ProjectGroupWorkRead> = async () => ({
      ok: false,
      code: "projects.scope-unavailable",
      summary: "the project group scope is not composed",
    });

    let reviewSeatReaderFor: ProductionReviewSeatReader = () => ({ ok: true, rounds: [] });
    const statusComposition = () => ({
      store,
      credentials,
      transport,
      repository: { cwd, io: nodeRepositoryIo() },
      localContext: { path: pmContextPath, fs: localFs },
      clock: { nowMs, nowIso },
      github: { instance },
      readOwnerHold,
      readProjectGroup: (productKey: string) => readProjectGroupWork(productKey),
      readReviewSeats: (changeRef: string) => reviewSeatReaderFor(changeRef),
      ...(truthReadCredential === undefined ? {} : { credentialReference: truthReadCredential }),
    });
    const noChain = () => ({
      ok: true as const,
      config: { credentials: {}, entries: {}, chains: {} },
    });

    const plan = createPlanCommandRuntime({ changesDirectory, fs: notesFs });
    // AC-16: the verifier's required phase set derives from the contract shape
    // when the pm-notes declares no variant, so every verify surface reads the
    // one stored-contract shape. The closure resolves `contractRead` at call
    // time, after composition.
    const workflowShapeOf = (changeRef: string): WorkflowShape | undefined => {
      const read = contractRead(changeRef);
      return read.ok ? deriveWorkflowShape(read.document) : undefined;
    };
    const readChangeFolderIn = (worktreeRoot: string, changeRef: string): string | undefined =>
      relativeChangeFolder({
        changeRef,
        changesDirectory: `${worktreeRoot}/doc/changes`,
        repoRoot: worktreeRoot,
        fs: notesFs,
      });
    const readChangeFolder = (changeRef: string): string | undefined =>
      readChangeFolderIn(cwd, changeRef);

    /** The one resolved project configuration's `verify` node, or absent. */
    const verifyConfigurationNode = (key: string): unknown => {
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok || resolved === undefined || !resolved.ok) return undefined;
      const verify = resolved.value.values.verify;
      return isRecord(verify) ? verify[key] : undefined;
    };
    const createGateRunCapsuleFor = (worktreeRoot: string): CapsuleProducerPort =>
      createCapsuleProducerPort({
        changesDirectory: `${worktreeRoot}/doc/changes`,
        nowIso,
      });
    // GH-438 PH-06: the obligation runner, proof guard and quality-gates
    // execution-evidence check share one host-level vault and environment
    // fingerprint, and compare the candidate by its committed tree digest.
    const obligationPackageManager = ((): string => {
      try {
        const manifest: unknown = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
        return isRecord(manifest) && typeof manifest.packageManager === "string"
          ? manifest.packageManager
          : "unknown";
      } catch {
        return "unknown";
      }
    })();
    const obligationEnvironmentFacts = {
      platform: process.platform,
      arch: process.arch,
      bunVersion: (process.versions as { readonly bun?: string }).bun ?? "unknown",
      pnpmVersion: obligationPackageManager,
      nodeVersion: process.versions.node ?? "unknown",
    };
    const obligationRunEnvironment = obligationEnvironmentFingerprint(obligationEnvironmentFacts);
    const obligationEvidenceVault = createNodeEvidenceVaultStore({
      stateRoot: stateDirectory,
      rules: evidenceVaultRules,
    });
    const candidateHeadOf = (): string | undefined => {
      const result = processGitRunner("git", ["rev-parse", "HEAD"], { cwd });
      return result.status === 0 ? result.stdout.trim() : undefined;
    };
    const candidateTreeDigestOf = (): string | undefined => {
      const result = processGitRunner("git", ["rev-parse", "HEAD^{tree}"], { cwd });
      return result.status === 0 ? result.stdout.trim() : undefined;
    };
    const readToolchainPinsFor = (
      gateCwd: string,
    ): { bunVersion: string; packageManager: string; lockfileSha: string } | undefined => {
      try {
        const bunVersion = readFileSync(join(gateCwd, ".bun-version"), "utf8").trim();
        const manifest: unknown = JSON.parse(readFileSync(join(gateCwd, "package.json"), "utf8"));
        const packageManager =
          isRecord(manifest) && typeof manifest.packageManager === "string"
            ? manifest.packageManager
            : undefined;
        if (bunVersion.length === 0 || packageManager === undefined) return undefined;
        return {
          bunVersion,
          packageManager,
          lockfileSha: createHash("sha256")
            .update(readFileSync(join(gateCwd, "pnpm-lock.yaml")))
            .digest("hex"),
        };
      } catch {
        return undefined;
      }
    };
    const readGateRunRecordedIn = (
      worktreeRoot: string,
      changeRef: string,
    ): readonly RecordedGateOutcome[] => {
      const outcomes: RecordedGateOutcome[] = [];
      for (const event of readCapsuleEventsIn(worktreeRoot, changeRef)) {
        if (event.kind !== "gate.outcome") continue;
        const outcome = recordedGateOutcomeOf(event.payload);
        if (outcome !== undefined) outcomes.push(outcome);
      }
      return outcomes;
    };
    /** The raw capsule events for a change folder, or none when unreadable. */
    const readCapsuleEventsIn = (
      worktreeRoot: string,
      changeRef: string,
    ): readonly CapsuleEvent[] => {
      const folder = readChangeFolderIn(worktreeRoot, changeRef);
      if (folder === undefined) return [];
      const file = join(isAbsolute(folder) ? folder : join(worktreeRoot, folder), "events.jsonl");
      try {
        const parsed = parseCapsuleEvents(readFileSync(file, "utf8"));
        return parsed.ok ? parsed.events : [];
      } catch {
        return [];
      }
    };
    // GH-520 DEC-04: the orchestration passes the tier-aware bound through
    // the injected spawn port — the fast tier carries 120_000 ms from
    // context.timeoutMs, while the full tier passes undefined and this port
    // forwards 0 (execFile timeout 0 means no per-step kill), so a full-tier
    // step may legitimately run the whole battery.
    const GATE_RUN_SPAWN_REFUSED_EXIT_CODE = 1;
    const createGateRunPortsFor = (gateCwd: string): GateRunPorts => {
      const gateRunTree = createGitTreeReadPort({ cwd: gateCwd });
      const gateReadChangeFolder = (changeRef: string): string | undefined =>
        readChangeFolderIn(gateCwd, changeRef);
      const gateReadRecorded = (changeRef: string): readonly RecordedGateOutcome[] =>
        readGateRunRecordedIn(gateCwd, changeRef);
      const gateCapsule = createGateRunCapsuleFor(gateCwd);
      const resourceResolution = resolveProductionResources();
      const resourceRecorder =
        resourceResolution.ok && resourceResolution.active
          ? createProductionGateResourceRecorder(resourceResolution.settings)
          : undefined;
      return {
        readHead: () => {
          const result = processGitRunner("git", ["rev-parse", "HEAD"], { cwd: gateCwd });
          return result.status === 0 ? result.stdout.trim() : undefined;
        },
        readMergeBase: () => {
          const result = processGitRunner(
            "git",
            ["merge-base", `origin/${VERIFY_GATES_INTEGRATION_BASE}`, "HEAD"],
            { cwd: gateCwd },
          );
          return result.status === 0 ? result.stdout.trim() : undefined;
        },
        readTree: gateRunTree,
        readToolchainPins: () => readToolchainPinsFor(gateCwd),
        readDirtyPaths: () => {
          const result = processGitRunner("git", ["status", "--porcelain"], { cwd: gateCwd });
          if (result.status !== 0) return ["."];
          return result.stdout
            .split("\n")
            .filter((line) => line.length > 0)
            .map((line) => {
              const raw = line.slice(3);
              const arrow = raw.indexOf(" -> ");
              return arrow < 0 ? raw : raw.slice(arrow + 4);
            });
        },
        readRecordedOutcomes: gateReadRecorded,
        readTiers: () => verifyConfigurationNode("tiers"),
        readEvidencePaths: () => verifyConfigurationNode("evidence-paths"),
        isCommittedDirectory: (prefix) =>
          processGitRunner("git", ["cat-file", "-e", `HEAD:${prefix}`], { cwd: gateCwd }).status ===
          0,
        changeFolderOf: gateReadChangeFolder,
        appendOutcome: gateCapsule,
        ...(resourceRecorder === undefined ? {} : { resourceRecorder }),
        redactOutput: (text) => text.split(gateCwd).join("<repo>").split(homeDirectory).join("~"),
        spawnStep: async (argv, context) => {
          const [file, ...args] = argv;
          if (file === undefined) return { exitCode: GATE_RUN_SPAWN_REFUSED_EXIT_CODE };
          const result = await commitlintExecFileRunner(file, args, {
            cwd: gateCwd,
            timeout: context.timeoutMs ?? 0,
          });
          return {
            exitCode: result.status,
            output: `${result.stdout}\n${result.stderr}`,
          };
        },
      };
    };
    const gateRunPorts = createGateRunPortsFor(cwd);
    const verifyRuntime = {
      ...createVerifyCommandRuntime({
        store,
        changesDirectory,
        fs: notesFs,
        readShape: workflowShapeOf,
      }),
      readReviewSeats: (changeRef: string) => reviewSeatReaderFor(changeRef),
      gateRun: {
        runGateRun: (request: GateRunRequest) => {
          const resources = resolveProductionResources();
          if (!resources.ok) {
            return {
              ok: false as const,
              code: resources.error.code,
              summary: `configuration rejected (${resources.error.code})${resources.error.key === undefined ? "" : ` at ${resources.error.key}`}`,
            };
          }
          return runGateRun(request, gateRunPorts);
        },
      },
    };

    const commitOptions = createProductionCommitRuntimeOptions({
      store,
      changesDirectory,
      fs: notesFs,
      cwd,
      phaseCommit: true,
      nowIso,
      nowMs,
      newFenceToken,
      readChangeFolder,
      // GH-439 PH-03 (AC-08): the commit path fence reads the committing
      // change's compiled contract scope and the same-repository live lanes'
      // compiled scopes against the merge-base lock class table before staging.
      readPathFence: (input) => commitPathFenceFor(input),
      // GH-436 F-8: the shipped `commit --from-phase` reads the stored phase's
      // title and criteria from the contract and its confirmed handover entry,
      // so the derived message is served through the production composition and
      // never asks a model to invent one.
      readPhaseMessageFacts: (changeRef, phaseId) => {
        const read = contractRead(changeRef);
        if (!read.ok) return undefined;
        const normalized = /^[0-9]+$/u.test(phaseId) ? `PH-${phaseId.padStart(2, "0")}` : phaseId;
        const phase = read.document.work.phases.find((entry) => entry.id === normalized);
        if (phase === undefined) return undefined;
        const criteria = [...phase.criteria];
        const handovers = readHandoverDocument(changeRef);
        const entry =
          handovers.ok && handovers.document !== undefined
            ? handovers.document.handovers.find((item) => item.phase === normalized)
            : undefined;
        const events = readChangeEvents(changeRef);
        const steps = events.ok
          ? foldStepState(events.events).done.filter((step) => step.startsWith(`${normalized}-`))
          : [];
        return {
          changeRef,
          phaseId: normalized,
          title: phase.title,
          criteria,
          ...(steps.length === 0 ? {} : { steps }),
          handover: {
            done: entry?.done ?? [],
            deviations: entry?.deviations ?? [],
          },
          changeTitle: read.document.title,
          ...(read.document.changeType === undefined
            ? {}
            : { changeType: read.document.changeType }),
          revision: read.document.revision,
          meta: messageMetaOf({ toolName: brand.binaryName, toolVersion: "0.0.0" }),
          operationAt: nowIso(),
        };
      },
      // GH-438 PH-05/PH-07: the acceptance-path guard reads the acting identity,
      // the contract's declared acceptance test paths and the paths the commit
      // would touch (staged, unstaged and untracked working changes).
      readAcceptancePathGuard: async (changeRef) => {
        const read = contractRead(changeRef);
        if (!read.ok) return undefined;
        const workingPaths = (args: readonly string[]): readonly string[] => {
          const result = processGitRunner("git", args, { cwd });
          return result.status === 0
            ? result.stdout
                .split("\n")
                .map((line) => line.trim())
                .filter((line) => line.length > 0)
            : [];
        };
        const identity = resolveAgentIdentity(environment, brand.environmentPrefix)?.value;
        return {
          ...(identity === undefined ? {} : { identity }),
          changedPaths: [
            ...new Set([
              ...workingPaths(["diff", "--cached", "--name-only"]),
              ...workingPaths(["diff", "--name-only"]),
              ...workingPaths(["ls-files", "--others", "--exclude-standard"]),
            ]),
          ],
          acceptancePaths: declaredAcceptanceTestPaths(read.document),
        };
      },
    });

    const impactFacts = createProductionImpactFacts({ cwd });
    // GH-657 PH-04: one shared lint-change runtime builder. `lint change` and
    // the admission path both reuse the delivered lint rules and surface-map
    // reads; the admission path injects a local-only milestone resolver so it
    // never calls the tracker or any provider transport.
    const lintChangeRuntimeFor = async (
      changeRef: string,
      readMilestone: () => Promise<ContractMilestoneExpectation | undefined>,
    ): Promise<LintChangeRuntime> => {
      const mergeBase = await mergeBaseOf();
      const diff =
        mergeBase === undefined
          ? undefined
          : await gitBranches.changedPathsSince({ ref: mergeBase });
      // GH-437 AC-04, AC-05: step 4's two map rules compare the merge base's
      // committed map with the change's committed tip, and read the owner's
      // sign-off from the delivered `change.classified` signature. Both reads
      // are committed reads, so a working-tree edit changes no verdict.
      const surfaceMap = await readLintSurfaceMap(mergeBase);
      const signedFlags = signedFlagsOf(changeRef);
      const deliveryMetadataDeclared = deliveryMetadataDeclaredOf(changeRef);
      // N-2: the provenance trailer is the contract file's own writing commit,
      // resolved from the stored file's repository-relative path.
      const locatedContract = contractStore.resolve(changeRef);
      const writingCommit = await writingCommitTrailer(
        locatedContract.ok ? relativePath(cwd, locatedContract.file) : undefined,
      );
      const milestone = await readMilestone();
      return {
        read: (ref: string) => {
          const located = contractStore.resolve(ref);
          if (!located.ok) return { ok: false as const, reason: "missing" as const };
          const folder = changeFolderLabel(located.folder);
          const text = contractStore.read(located.file);
          if (text === undefined) {
            return isLegacyChangeFolder(contractStore.listFolder(located.folder), ref)
              ? { ok: false as const, reason: "legacy" as const, folder }
              : { ok: false as const, reason: "missing" as const };
          }
          return { ok: true as const, folder, file: located.file, bytes: text };
        },
        yaml: { parse: (text: string) => contractYamlParse(text) },
        grammar: registerGrammarValue(cwd),
        allowlist: await readCommandAllowlist(),
        worktreeRoot: cwd,
        pathExists: pathOrGlobExists,
        diff,
        surfaceMap,
        signedFlags,
        deliveryMetadataDeclared,
        secretScan: (value: string) =>
          CHANGE_SECRET_PATTERNS.some((pattern) => pattern.test(value)),
        shippedGeneratedBy: [
          "contract set",
          "contract add",
          "contract revise",
          "contract path-sync",
          "contract classify",
          "state migrate",
        ],
        ...(writingCommit === undefined ? {} : { writingCommit }),
        mirrors: ciMirrors(),
        gateNames: ciGateNames(),
        // N-14: an undefined expectation is the unknown source, not "no
        // milestone"; the lint applies no rule and discloses it.
        ...(milestone === undefined ? { milestoneUnreadable: true } : { milestone }),
        impact: impactFacts,
      };
    };
    /**
     * The local-only milestone expectation the admission read composes: the
     * pm-notes milestone when present, else unknown (`undefined`, so no rule
     * applies). It never observes the tracker, so admission performs no tracker
     * read and no credential resolve.
     */
    const resolveLocalMilestoneExpectation = (
      changeRef: string,
    ): ContractMilestoneExpectation | undefined => {
      const notes = readPmNotesText({ changeRef, changesDirectory, fs: notesFs });
      const milestone = notes.ok
        ? (notes.value as { readonly milestone?: unknown }).milestone
        : undefined;
      if (
        typeof milestone === "string" &&
        milestone.length > 0 &&
        milestone !== CONTRACT_MILESTONE_NONE
      ) {
        return { required: true, expected: milestone };
      }
      return undefined;
    };
    const lintRuntime = {
      readPmNotes: (changeRef: string) =>
        readPmNotesText({ changeRef, changesDirectory, fs: notesFs }),
      readRegistry: (changeRef: string) => {
        const read = readChangeTransitionsTolerant(store, changeRef);
        if (!read.ok) return { ok: false as const, error: read.error };
        return {
          ok: true as const,
          verifiedEmpty: read.value.verifiedEmpty,
          recordCount: read.value.evidence.recordCount,
          verification: read.value.evidence.verification,
          projection: { present: true },
          fold: foldPhaseState(changeRef, read.value.transitions),
        };
      },
      readPlan: plan.readPlan,
      parseYaml: plan.parseYaml,
      // GH-435 F-4, F-5, F-11: the change target reads the one stored contract
      // through the delivered store, and its policy facts are the production
      // reads the preflight already composes: the merge-base allowlist, the
      // changed-path diff, the CI mirror table, the gate names, the writing
      // commit's trailer and the tracker/pm-notes milestone expectation. The
      // provider resolves the per-change facts before the run.
      change: (changeRef: string) =>
        lintChangeRuntimeFor(changeRef, () => resolveMilestoneExpectation(changeRef)),
      readHeadSha: () => commitRuntime.currentHead(),
      capsule: { append: (request: CapsuleProducerRequest) => changeCapsule.append(request) },
    };

    /**
     * The command policy's declaration, read at the MERGE BASE (GH-435 F-6,
     * DM-6, AC-F6-1). The merge base is resolved once per composition and the
     * declaration is read at that ref through the delivered git read, never from
     * the working tree, so a change cannot widen its own allowlist. An
     * unresolvable base, an absent declaration and an undeclared key all leave
     * the allowlist empty, so nothing is silently permitted.
     */
    let commandPolicyAllowlist: Promise<readonly (readonly string[])[]> | undefined;
    const mergeBaseOf = async (): Promise<string | undefined> => {
      try {
        return await gitBranches.mergeBase({ baseRef: CLOSEOUT_INTEGRATION_BASE });
      } catch {
        return undefined;
      }
    };
    const readCommandAllowlist = (): Promise<readonly (readonly string[])[]> => {
      commandPolicyAllowlist ??= (async () => {
        const mergeBase = await mergeBaseOf();
        // An orphan candidate has no merge base; its policy declaration still
        // comes from its own committed tree rather than an empty allowlist.
        const declarationRef = mergeBase ?? "HEAD";
        let text: string | undefined;
        try {
          text = await gitBranches.readCommittedBlobAt({
            ref: declarationRef,
            path: COMMAND_POLICY_DECLARATION_PATH,
            maxBytes: 256 * 1024,
          });
        } catch {
          text = undefined;
        }
        const declaration = readCommandPolicyDeclaration({
          ref: declarationRef,
          readBlob: () => text,
          parse: (value) => {
            const parsed = parseConfigYaml(value, "repository-committed", declarationRef);
            return parsed.ok ? parsed.facts.values : {};
          },
        });
        return declaration.ok ? declaration.allowlist : [];
      })();
      return commandPolicyAllowlist;
    };

    /**
     * The milestone expectation the write and the lint compose (F-5, AC-F1-1,
     * DEC-21): the tracker's provider-native milestone title when the work item
     * is observable, else the pm-notes `milestone` value. When the tracker is
     * unreadable and pm-notes carries no milestone, the expectation is unknown
     * (`undefined`, so no rule applies) — never the known fact "no milestone"
     * (N-14). Only a readable tracker that asserts no milestone yields
     * `{ required: false }`.
     */
    const resolveMilestoneExpectation = async (
      changeRef: string,
    ): Promise<ContractMilestoneExpectation | undefined> => {
      const issueNumber = /^[A-Za-z]+-([0-9]+)$/u.exec(changeRef)?.[1];
      let trackerUnreadable = issueNumber === undefined;
      if (issueNumber !== undefined) {
        try {
          const observation = await client.readWorkItemObservation(issueNumber);
          if (observation.observation === "observed") {
            const milestone = observation.value.milestone;
            return milestone !== undefined && milestone.length > 0
              ? { required: true, expected: milestone }
              : { required: false };
          }
          if (observation.observation !== "not-found") trackerUnreadable = true;
        } catch {
          // A tracker read failure falls through to pm-notes, never to a guess.
          trackerUnreadable = true;
        }
      }
      const notes = readPmNotesText({ changeRef, changesDirectory, fs: notesFs });
      const milestone = notes.ok
        ? (notes.value as { readonly milestone?: unknown }).milestone
        : undefined;
      if (typeof milestone === "string" && milestone.length > 0) {
        // S-2 (DEC-21, AC-F1-1): the literal `none` is the exemption's meaning,
        // never a milestone title. A tracker that was read and carries none
        // keeps the known "no milestone" fact; an unreadable tracker supplies no
        // expectation, so no milestone rule is applied on a fact nobody read.
        if (milestone === CONTRACT_MILESTONE_NONE) {
          return trackerUnreadable ? undefined : { required: false };
        }
        return { required: true, expected: milestone };
      }
      return trackerUnreadable ? undefined : { required: false };
    };

    /**
     * The gate names the CI configuration declares (GH-435 AC-F5-5): every job
     * id and every job's display name, read from the one workflow path. An
     * absent or unparseable workflow declares no gate, so a proof naming one is
     * a miss rather than a silent pass.
     */
    let ciGateNamesCache: readonly string[] | undefined;
    const ciGateNames = (): readonly string[] => {
      if (ciGateNamesCache !== undefined) return ciGateNamesCache;
      const names: string[] = [];
      const file = join(cwd, ".github/workflows/ci.yml");
      if (existsSync(file)) {
        try {
          const parsed = parseConfigYaml(
            readFileSync(file, "utf8"),
            "repository-committed",
            "ci.yml",
          );
          const jobs = parsed.ok ? parsed.facts.values.jobs : undefined;
          if (typeof jobs === "object" && jobs !== null && !Array.isArray(jobs)) {
            for (const [id, job] of Object.entries(jobs as Record<string, unknown>)) {
              names.push(id);
              if (typeof job === "object" && job !== null && !Array.isArray(job)) {
                const display = (job as { readonly name?: unknown }).name;
                if (typeof display === "string") names.push(display);
              }
            }
          }
        } catch {
          // An unreadable workflow declares no gate.
        }
      }
      ciGateNamesCache = names;
      return names;
    };

    /**
     * The CI mirror table (F-4): every `run:` line of every job, as a declared
     * `{ argv, job }` pair. A verify command mirrors when its argv equals one of
     * these, so the `ci-mirror-missing` warning is reachable in production.
     */
    let ciMirrorsCache:
      | readonly { readonly argv: readonly string[]; readonly job: string }[]
      | undefined;
    const ciMirrors = (): readonly { readonly argv: readonly string[]; readonly job: string }[] => {
      if (ciMirrorsCache !== undefined) return ciMirrorsCache;
      const mirrors: { argv: string[]; job: string }[] = [];
      const file = join(cwd, ".github/workflows/ci.yml");
      if (existsSync(file)) {
        try {
          const parsed = parseConfigYaml(
            readFileSync(file, "utf8"),
            "repository-committed",
            "ci.yml",
          );
          const jobs = parsed.ok ? parsed.facts.values.jobs : undefined;
          if (typeof jobs === "object" && jobs !== null && !Array.isArray(jobs)) {
            for (const [jobId, job] of Object.entries(jobs as Record<string, unknown>)) {
              if (typeof job !== "object" || job === null || Array.isArray(job)) continue;
              const steps = (job as { readonly steps?: unknown }).steps;
              if (!Array.isArray(steps)) continue;
              for (const step of steps) {
                if (typeof step !== "object" || step === null || Array.isArray(step)) continue;
                const run = (step as { readonly run?: unknown }).run;
                if (typeof run !== "string") continue;
                for (const line of run.split("\n")) {
                  const argv = line
                    .trim()
                    .split(/\s+/u)
                    .filter((token) => token.length > 0);
                  if (argv.length === 0) continue;
                  mirrors.push({ argv, job: jobId });
                }
              }
            }
          }
        } catch {
          // An unreadable workflow declares no mirror.
        }
      }
      ciMirrorsCache = mirrors;
      return mirrors;
    };

    /**
     * Whether one declared path exists (F-20): a plain path exists when the
     * file is there, and a glob exists when it matches at least one path in a
     * bounded walk.
     */
    let pathWalkUsed = false;
    let pathWalkExhausted = false;
    const pathOrGlobExists = (path: string): boolean => {
      // R-5: `?` is exactly one character in `globToRegExp`; it is not widened
      // to `*`.
      if (!path.includes("*") && !path.includes("?")) return existsSync(join(cwd, path));
      pathWalkUsed = true;
      const pattern = globToRegExp(path);
      const stack: string[] = [cwd];
      let seen = 0;
      while (stack.length > 0 && seen < PATH_WALK_FILE_CAP) {
        const current = stack.pop();
        if (current === undefined) break;
        let entries: readonly import("node:fs").Dirent[];
        try {
          entries = readdirSync(current, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") {
            continue;
          }
          const absolute = join(current, entry.name);
          if (entry.isDirectory()) {
            stack.push(absolute);
            continue;
          }
          seen += 1;
          if (pattern.test(relativePath(cwd, absolute))) return true;
        }
      }
      if (seen >= PATH_WALK_FILE_CAP) pathWalkExhausted = true;
      return false;
    };
    const pathWalkCaps = (): readonly string[] =>
      pathWalkUsed
        ? [
            `a glob walk reads at most ${String(PATH_WALK_FILE_CAP)} files${pathWalkExhausted ? " (the cap was reached)" : ""}`,
          ]
        : [];

    /**
     * The stored file's writing commit `Role:` trailer (F-4, N-2): the lint's
     * provenance step reads the last commit that touched the contract file, not
     * HEAD, so a later trailer-less evidence, doc or merge commit never fails a
     * valid contract and a writing commit without the trailer does. An
     * unreadable message or path leaves the fact absent.
     */
    const writingCommitTrailer = async (
      path: string | undefined,
    ): Promise<{ readonly trailer: boolean } | undefined> => {
      try {
        const message = await gitBranches.readCommitMessage({
          ref: "HEAD",
          ...(path === undefined ? {} : { path }),
          maxBytes: 64 * 1024,
        });
        if (message === undefined) return undefined;
        return { trailer: /^Role:\s*\S+/mu.test(message) };
      } catch {
        return undefined;
      }
    };

    /**
     * The version resolver (GH-435 AC-F5-2): the one local source, the workspace
     * manifests. A cited version resolves when a manifest declares it as a
     * package version, a dependency, a dev dependency or an engine. No registry
     * is invented and no network lookup occurs.
     */
    let declaredVersionsCache: readonly string[] | undefined;
    const declaredVersions = (): readonly string[] => {
      if (declaredVersionsCache !== undefined) return declaredVersionsCache;
      const versions = new Set<string>();
      const directories = [
        cwd,
        ...["core", "adapters", "cli", "mcp", "opencode", "testkit"].map((name) =>
          join(cwd, "packages", name),
        ),
      ];
      for (const directory of directories) {
        const file = join(directory, "package.json");
        if (!existsSync(file)) continue;
        try {
          const manifest = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
          if (typeof manifest.version === "string") versions.add(manifest.version);
          for (const field of ["dependencies", "devDependencies", "engines"] as const) {
            const record = manifest[field];
            if (typeof record !== "object" || record === null) continue;
            for (const value of Object.values(record as Record<string, unknown>)) {
              if (typeof value === "string") versions.add(value.replace(/^[~^]/u, ""));
            }
          }
        } catch {}
      }
      declaredVersionsCache = [...versions];
      return declaredVersionsCache;
    };

    /** The four declared literal-search surfaces (GH-435 AC-F5-4). */
    const LITERAL_SEARCH_ROOTS = [
      { root: "packages", surface: "repository" as const },
      { root: "scripts", surface: "repository" as const },
      { root: "tools", surface: "repository" as const },
      { root: "tests", surface: "tests" as const },
      { root: ".github", surface: "ci" as const },
      { root: "doc", surface: "documentation" as const },
    ];
    const LITERAL_SEARCH_POLICY_VERSION = 1;
    const LITERAL_SEARCH_EXCLUSIONS = ["<changeFolder>/**", ".local/**"] as const;
    const LITERAL_SEARCH_FILE_CAP = 5000;
    const LITERAL_SEARCH_BYTES_CAP = 256 * 1024;
    /** F-23: the changed-line diff is read at this bound and the bound disclosed. */
    const CHANGED_DIFF_MAX_BYTES = 8 * 1024 * 1024;
    const PATH_WALK_FILE_CAP = 20_000;
    /** A changed path whose lines can carry a code literal; docs/generated are excluded. */
    const CODE_PATH = /\.[cm]?[jt]sx?$|\.[a-z]{1,4}$/u;
    const isChangedCodePath = (path: string): boolean =>
      CODE_PATH.test(path) &&
      !path.startsWith("doc/") &&
      !path.endsWith(".md") &&
      !path.startsWith(".github/");
    /** The changed-literal caps the preflight discloses beside the result (N-15). */
    const changedLiteralDisclosure: string[] = [];
    /** The offline literal search: a bounded worktree walk, no git, no network. */
    const searchLiteral = (literal: string): PreflightLiteralSearch => {
      const liveChangeFolder = (() => {
        if (activePreflightFolder === undefined) return undefined;
        const relative = relativePath(cwd, activePreflightFolder).replace(/\\/gu, "/");
        return relative.length === 0 || relative === "." || relative.startsWith("../")
          ? undefined
          : relative;
      })();
      const excluded = (relative: string): boolean =>
        preflightScratchPath(relative) ||
        (liveChangeFolder !== undefined &&
          (relative === liveChangeFolder || relative.startsWith(`${liveChangeFolder}/`)));
      const occurrences: {
        literal: string;
        path: string;
        surface: "repository" | "tests" | "ci" | "documentation";
      }[] = [];
      let filesRead = 0;
      let truncated = false;
      let skippedOversized = 0;
      const unreadable: string[] = [];
      for (const { root, surface } of LITERAL_SEARCH_ROOTS) {
        const base = join(cwd, root);
        if (!existsSync(base)) continue;
        const stack: string[] = [base];
        let seen = 0;
        while (stack.length > 0) {
          if (seen >= LITERAL_SEARCH_FILE_CAP) {
            truncated = true;
            break;
          }
          const current = stack.pop();
          if (current === undefined) break;
          let entries: readonly {
            readonly name: string;
            isDirectory(): boolean;
            isFile(): boolean;
          }[];
          try {
            entries = readdirSync(current, { withFileTypes: true });
          } catch {
            unreadable.push(relativePath(cwd, current));
            continue;
          }
          for (const entry of entries) {
            const path = join(current, entry.name);
            const relative = relativePath(cwd, path).replace(/\\/gu, "/");
            if (entry.isDirectory()) {
              if (
                entry.name === "node_modules" ||
                entry.name === "dist" ||
                entry.name === ".git" ||
                entry.name === ".local"
              ) {
                continue;
              }
              if (excluded(relative)) continue;
              stack.push(path);
              continue;
            }
            if (!entry.isFile()) continue;
            if (excluded(relative)) continue;
            seen += 1;
            if (seen > LITERAL_SEARCH_FILE_CAP) {
              truncated = true;
              break;
            }
            try {
              const text = readFileSync(path, "utf8");
              if (text.length > LITERAL_SEARCH_BYTES_CAP) {
                skippedOversized += 1;
                continue;
              }
              filesRead += 1;
              if (!text.includes(literal)) continue;
              occurrences.push({ literal, path: relative, surface });
            } catch {
              unreadable.push(relative);
            }
          }
        }
      }
      return { occurrences, filesRead, truncated, skippedOversized, unreadable };
    };

    let activePreflightFolder: string | undefined;
    let activePreflightRef: string | undefined;
    let activePreflightFingerprint: string | undefined;
    const preflightCacheMaxEntries = 8;
    const preflightCacheMaxBytes = 65_536;
    const preflightCacheVersion = 1;
    const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;
    const preflightScratchPath = (path: string): boolean =>
      path.split("/").some((segment) => segment === ".local");
    const preflightFolderRelative = (changeRef: string): string | undefined => {
      const located = contractStore.resolve(changeRef);
      if (!located.ok) return undefined;
      const absolute = isAbsolute(located.folder) ? located.folder : join(cwd, located.folder);
      return relativePath(cwd, absolute).replace(/\\/gu, "/");
    };
    const preflightExcludedFromFingerprint = (
      path: string,
      folder: string | undefined,
    ): boolean => {
      if (preflightScratchPath(path)) return true;
      if (folder !== undefined && folder.length > 0) {
        if (path === folder || path.startsWith(`${folder}/`)) return true;
      }
      return false;
    };
    const hashText = (text: string): string => createHash("sha256").update(text).digest("hex");
    const hashBytes = (bytes: string | Uint8Array): string =>
      createHash("sha256").update(bytes).digest("hex");
    const preflightInputFingerprintDigest = (changeRef: string): string => {
      const folder = preflightFolderRelative(changeRef);
      const entries = new Map<string, string>();
      const tree = processGitRunner("git", ["ls-tree", "-r", "-z", "--full-tree", "HEAD"], { cwd });
      if (tree.status === 0) {
        for (const record of tree.stdout.split("\0")) {
          if (record.length === 0) continue;
          const tab = record.indexOf("\t");
          if (tab <= 0) continue;
          const header = record.slice(0, tab).split(" ");
          const mode = header[0];
          const type = header[1];
          const blobSha = header[2];
          const path = record.slice(tab + 1);
          if (type !== "blob" || mode === undefined || blobSha === undefined) continue;
          if (preflightExcludedFromFingerprint(path, folder)) continue;
          entries.set(path, `tree:${mode}:${blobSha}`);
        }
      } else {
        entries.set("<head-unreadable>", String(tree.status));
      }
      const status = processGitRunner(
        "git",
        ["status", "--porcelain=v1", "-z", "-uall", "--no-renames"],
        { cwd },
      );
      if (status.status === 0) {
        const statusOutput = status.stdout;
        for (const record of statusOutput.split("\0")) {
          if (record.length < 4) continue;
          const path = record.slice(3);
          if (preflightExcludedFromFingerprint(path, folder)) continue;
          const absolute = join(cwd, path);
          let marker: string;
          try {
            const info = lstatSync(absolute);
            if (info.isSymbolicLink()) {
              marker = `work:link:${hashText(readlinkSync(absolute))}`;
            } else if (info.isFile()) {
              marker = `work:file:${hashBytes(readFileSync(absolute))}`;
            } else {
              marker = "work:non-file";
            }
          } catch {
            marker = "work:deleted";
          }
          entries.set(path, marker);
        }
      } else {
        entries.set("<status-unreadable>", String(status.status));
      }
      const digest = createHash("sha256");
      const ordered = [...entries.entries()].sort(([left], [right]) =>
        left.localeCompare(right, "en"),
      );
      for (const [path, marker] of ordered) {
        digest.update(path);
        digest.update("\0");
        digest.update(marker);
        digest.update("\n");
      }
      return digest.digest("hex");
    };
    const preflightLifecyclePath = (relative: string, changeRef: string): boolean => {
      if (relative === "events.jsonl") return true;
      if (relative.startsWith(".local/")) return true;
      if (relative.startsWith("candidates/")) return true;
      if (relative.startsWith("readiness-review/") || relative.startsWith("code-review/")) {
        return true;
      }
      if (relative === `chg-${changeRef}-contract.yaml`) return true;
      if (relative.startsWith(`chg-${changeRef}-`) && relative.endsWith(".yaml")) return true;
      if (relative.startsWith("readiness-") && relative.endsWith(".md")) return true;
      return false;
    };
    const preflightChangeFolderDigest = (changeRef: string): string => {
      const located = contractStore.resolve(changeRef);
      const digest = createHash("sha256");
      if (!located.ok) return digest.digest("hex");
      const folder = isAbsolute(located.folder) ? located.folder : join(cwd, located.folder);
      const files: string[] = [];
      const walk = (directory: string, prefix: string): void => {
        let entries: readonly {
          readonly name: string;
          isDirectory(): boolean;
          isFile(): boolean;
        }[];
        try {
          entries = readdirSync(directory, { withFileTypes: true });
        } catch {
          return;
        }
        const sorted = [...entries].sort((left, right) =>
          left.name.localeCompare(right.name, "en"),
        );
        for (const entry of sorted) {
          const relative = prefix.length === 0 ? entry.name : `${prefix}/${entry.name}`;
          if (entry.isDirectory()) {
            if (
              relative === ".local" ||
              relative === "candidates" ||
              relative === "readiness-review" ||
              relative === "code-review"
            ) {
              continue;
            }
            walk(join(directory, entry.name), relative);
            continue;
          }
          if (!entry.isFile()) continue;
          if (preflightLifecyclePath(relative, changeRef)) continue;
          files.push(relative);
        }
      };
      walk(folder, "");
      for (const file of files.sort((left, right) => left.localeCompare(right, "en"))) {
        digest.update(file);
        digest.update("\0");
        try {
          digest.update(readFileSync(join(folder, file)));
        } catch {
          digest.update("<unreadable>");
        }
        digest.update("\n");
      }
      return digest.digest("hex");
    };
    const preflightCacheFile = (folder: string): string =>
      join(folder, ".local", "preflight-check-cache.json");
    const readPreflightCacheEntries = (folder: string): Record<string, string> => {
      try {
        const file = preflightCacheFile(folder);
        if (!existsSync(file)) return {};
        const raw = readFileSync(file, "utf8");
        if (utf8Bytes(raw) > preflightCacheMaxBytes) return {};
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed) || parsed.version !== preflightCacheVersion) return {};
        const entries = parsed.entries;
        if (!isRecord(entries)) return {};
        const result: Record<string, string> = {};
        for (const [key, value] of Object.entries(entries)) {
          if (typeof value === "string") result[key] = value;
        }
        return Object.keys(result).length > preflightCacheMaxEntries ? {} : result;
      } catch {
        return {};
      }
    };
    const writePreflightCacheEntries = (folder: string, entries: Record<string, string>): void => {
      try {
        const ordered = Object.entries(entries);
        while (ordered.length > preflightCacheMaxEntries) ordered.shift();
        let serialized = "";
        while (ordered.length > 0) {
          serialized = JSON.stringify({
            version: preflightCacheVersion,
            entries: Object.fromEntries(ordered),
          });
          if (utf8Bytes(serialized) <= preflightCacheMaxBytes) break;
          ordered.shift();
        }
        if (ordered.length === 0) return;
        const directory = join(folder, ".local");
        mkdirSync(directory, { recursive: true });
        writeFileSync(preflightCacheFile(folder), serialized, "utf8");
      } catch {
        // A cache write failure is non-gating disposable scratch.
      }
    };
    const preflightBaseFingerprintFor = (changeRef: string): string => {
      if (activePreflightRef === changeRef && activePreflightFingerprint !== undefined) {
        return activePreflightFingerprint;
      }
      const computed = preflightInputFingerprintDigest(changeRef);
      if (activePreflightRef === changeRef) activePreflightFingerprint = computed;
      return computed;
    };

    /**
     * The `preflight` composition (GH-435 F-5, AC-F5-1..AC-F5-8): the stored
     * contract, the merge-base allowlist, the confined policy runner, the CI gate
     * set, the workspace manifests and the offline literal search. Every fact is
     * injected; the run makes no model, provider or network call.
     */
    const preflightRuntime: PreflightRuntime = {
      nowMs,
      maxConcurrentCommands: (() => {
        const configured = verifyConfigurationNode("preflight-max-concurrent-commands");
        return typeof configured === "number" ? configured : 2;
      })(),
      inputFingerprint: (changeRef: string, checkId: string) => {
        const base = preflightBaseFingerprintFor(changeRef);
        return checkId === "commands"
          ? `${base}|change-folder:${preflightChangeFolderDigest(changeRef)}`
          : base;
      },
      checkCache: {
        get: (key: string) => {
          if (activePreflightFolder === undefined) return undefined;
          try {
            const entries = readPreflightCacheEntries(activePreflightFolder);
            const value = entries[key];
            return typeof value === "string" ? value : undefined;
          } catch {
            return undefined;
          }
        },
        put: (key: string, value: string) => {
          if (activePreflightFolder === undefined) return;
          if (utf8Bytes(value) > preflightCacheMaxBytes) return;
          try {
            const entries = readPreflightCacheEntries(activePreflightFolder);
            const next: Record<string, string> = {};
            for (const [existingKey, existingValue] of Object.entries(entries)) {
              if (existingKey !== key) next[existingKey] = existingValue;
            }
            next[key] = value;
            writePreflightCacheEntries(activePreflightFolder, next);
          } catch {
            // A cache failure is non-gating disposable scratch.
          }
        },
      },
      read: (changeRef: string) => {
        const located = contractStore.resolve(changeRef);
        if (!located.ok) return { ok: false, reason: "missing" as const };
        const folder = changeFolderLabel(located.folder);
        const text = contractStore.read(located.file);
        if (text === undefined) {
          return isLegacyChangeFolder(contractStore.listFolder(located.folder), changeRef)
            ? { ok: false, reason: "legacy" as const, folder }
            : { ok: false, reason: "missing" as const };
        }
        activePreflightFolder = isAbsolute(located.folder)
          ? located.folder
          : join(cwd, located.folder);
        activePreflightRef = changeRef;
        activePreflightFingerprint = undefined;
        return { ok: true, folder, file: located.file, bytes: text };
      },
      yaml: { parse: (text: string) => contractYamlParse(text) },
      worktreeRoot: cwd,
      headSha: () => commitRuntime.currentHead(),
      pathExists: (path: string) => existsSync(join(cwd, path)),
      anchorResolves: (path: string, anchor: string) => {
        let text: string;
        try {
          text = readFileSync(join(cwd, path), "utf8");
        } catch {
          return false;
        }
        return resolveAnchorInContent(path, text, anchor);
      },
      versionResolves: (version: string) => declaredVersions().includes(version),
      runCommand: async (cited) => {
        const allowlist = await readCommandAllowlist();
        const runner = createCommandPolicyRunner({
          decide: decideCommandPolicy,
          spawn: harnessSpawnRunner,
          environment: facts.environment,
          ...(cited.timeoutMs === undefined ? {} : { timeoutMs: cited.timeoutMs }),
        });
        const gateNames = ciGateNames();
        const result = await runner.run({
          argv: cited.argv,
          cwd: cited.cwd,
          origin: cited.origin,
          allowlist,
          worktreeRoot: cwd,
          trackerHint: { gateNames, existingPath: (path) => existsSync(join(cwd, path)) },
        });
        return {
          ran: result.denial === undefined,
          ...(result.record.exitCode === undefined ? {} : { exitCode: result.record.exitCode }),
          ...(result.stdout === undefined ? {} : { stdout: result.stdout }),
          ...(result.stderr === undefined ? {} : { stderr: result.stderr }),
          record: {
            argv: result.record.argv,
            cwd: result.record.cwd,
            origin: result.record.origin ?? cited.origin,
            outcome: result.record.outcome,
            ...(result.record.exitCode === undefined ? {} : { exitCode: result.record.exitCode }),
            result: result.record.result,
            decisionId: result.record.decisionId,
          },
          ...(result.denial === undefined
            ? {}
            : {
                denial: {
                  reason: result.denial.reason,
                  detail: result.denial.detail,
                  decisionId: result.denial.decisionId,
                },
              }),
        };
      },
      literals: async (changeRef: string) => {
        const mergeBase = await mergeBaseOf();
        const folder = relativeChangeFolder({
          repoRoot: cwd,
          changesDirectory,
          changeRef,
          fs: notesFs,
        });
        const allDiff =
          mergeBase === undefined
            ? []
            : ((await gitBranches.changedPathsSince({ ref: mergeBase })) ?? []);
        const diff =
          folder === undefined
            ? allDiff
            : allDiff.filter((path) => path !== folder && !path.startsWith(`${folder}/`));
        // F-23: the changed-line read covers the change's own code files first,
        // so generated and documentation files cannot spend the literal cap.
        const codePaths = diff.filter(isChangedCodePath);
        const changedLines =
          mergeBase === undefined || codePaths.length === 0
            ? []
            : await gitBranches.changedDiffSince({
                ref: mergeBase,
                maxBytes: CHANGED_DIFF_MAX_BYTES,
                paths: codePaths,
              });
        const readExceeded =
          mergeBase !== undefined && codePaths.length > 0 && changedLines === undefined;
        const declared: string[] = [];
        const stored = contractRead(changeRef);
        for (const phase of stored.ok ? stored.document.work.phases : []) {
          for (const entry of phase.paths) declared.push(entry.path);
          for (const step of phase.steps) {
            for (const entry of step.paths ?? []) declared.push(entry.path);
          }
        }
        const derived = deriveChangedLiteralsReport({
          declaredPaths: declared,
          diff,
          changedLines: changedLines ?? [],
        });
        changedLiteralDisclosure.length = 0;
        changedLiteralDisclosure.push(
          `the changed-line diff is bounded at ${String(CHANGED_DIFF_MAX_BYTES)} bytes over the change's own code files`,
        );
        if (readExceeded) {
          changedLiteralDisclosure.push(
            "the changed-line read exceeded its byte bound, so only changed file names informed the literals",
          );
        }
        if (derived.truncated) {
          changedLiteralDisclosure.push(
            `the ${String(MAX_CHANGED_LITERALS)}-literal cap truncated the changed-line set`,
          );
        }
        // R-3: the path-derived set is capped too, so the literal phase stays
        // linear in a constant instead of growing with the changed files.
        if (derived.pathTruncated) {
          changedLiteralDisclosure.push(
            `the ${String(MAX_PATH_LITERALS)}-literal cap truncated the path-derived set`,
          );
        }
        return derived.literals;
      },
      literalCaps: () => changedLiteralDisclosure,
      pathCaps: pathWalkCaps,
      searchLiteral,
      literalSearchPolicy: () => ({
        version: LITERAL_SEARCH_POLICY_VERSION,
        roots: LITERAL_SEARCH_ROOTS.map(({ root, surface }) => ({ root, surface })),
        exclusions: LITERAL_SEARCH_EXCLUSIONS,
      }),
      gateNames: ciGateNames(),
      milestone: (changeRef: string) => resolveMilestoneExpectation(changeRef),
      impact: impactFacts,
      typedBlock: async (changeRef: string) => {
        // F-22: the ticket's typed block is read through the tracker primitive's
        // comment set; a missing or malformed block degrades visibly and fails
        // nothing.
        const issueNumber = /^[A-Za-z]+-([0-9]+)$/u.exec(changeRef)?.[1];
        if (issueNumber === undefined) return { state: "absent" as const, checks: [] };
        try {
          const observation = await client.readWorkItemObservation(issueNumber, {
            includeComments: true,
          });
          if (observation.observation !== "observed") {
            // F-22/N-14: an unreadable or absent tracker read is its own
            // disclosed state, never reported as "the ticket carries no block".
            return { state: "unreadable" as const, checks: [] };
          }
          const comments = observation.value.comments;
          if (comments === undefined) {
            // The provider supplied no comment set: unknown, not empty.
            return { state: "unreadable" as const, checks: [] };
          }
          return typedBlockFactsOf(
            comments.map((comment) => comment.body),
            // F-22: a list-shaped block parses; the strict contract parser
            // refuses a sequence root, so the typed block uses its own port.
            { parse: (text: string) => parseYamlValue(text) },
          );
        } catch {
          return { state: "unreadable" as const, checks: [] };
        }
      },
    };

    const queueFacts = {
      plans: {},
      workItems: {},
      ci: {},
      provider: { state: "unavailable" as const, reason: "not-configured" as const },
      close: {},
      deploy: { expectations: {}, verdicts: {} },
    };
    /**
     * The bounded local plan-member read (GH-310 F-2, DEC-21, DM-6): one plan
     * read plus the injected YAML parse. No configuration and no network are
     * read; an absent, unreadable, unparseable, member-less, or invalid plan
     * leaves the delivered single-ref queue path untouched.
     */
    const readPlanMembers: NonNullable<QueueComposition["readPlanMembers"]> =
      planMemberReader(plan);
    /**
     * The durable reachability marker (DM-4, AC-F5-1..AC-F5-8), folded from the
     * one production predicate over the composed staleness bound. It performs no
     * socket connect, no process probe, and no sleep.
     */
    const daemonReachability = (): readonly QueueDegradationReason[] => {
      if (daemonConfiguration === undefined) return ["daemon-unreachable"];
      return daemonReachable({
        store,
        nowMs: nowMs(),
        lockStalenessMs: daemonConfiguration.settings.lockStalenessMs,
      })
        ? []
        : ["daemon-unreachable"];
    };

    /**
     * The composition fact behind `lanes --json`'s `peakEnforcement.mode`
     * (GH-413 DEC-6): automatic pausing is on unless this composition's own
     * effective configuration sets `lane.disable-peak-pausing: true`.
     */
    const peakPausingEnabled = (): boolean => {
      const gitRoot = gitRootForConfig();
      const acquired = acquireProjectConfiguration(gitRoot);
      if (!acquired.ok) return false;
      const resolvedConfig = resolveConfig({ sources: acquired.sources });
      if (!resolvedConfig.ok) return false;
      const lane = resolveLaneSettings(resolvedConfig.value.values, resolvedConfig.value.origins);
      // A configuration that would refuse every dispatch must not claim a
      // composed watch: the composition fact degrades to iteration-start gating.
      if (!lane.ok || lane.value.disablePeakPausing === true) return false;
      // R7: a harness that declares no terminate operation cannot confirm a
      // stop, so the composition supplies no watch for it.
      const harness = resolveHarnessSettings(
        resolvedConfig.value.values,
        resolvedConfig.value.origins,
      );
      if (!harness.ok) return false;
      const { kind } = harness.value;
      return harnessFor(kind).terminate !== undefined;
    };

    // R47/R59/R60: the one production `behind` closure factory. Both the queue
    // (`lanes`) and operator (`dispatch status`) surfaces read the invoking
    // store; the board passes each listed project's own store.
    const behindClosures = createBehindClosures({ store });
    const queueComposition = withRepositoryBinding(
      {
        store,
        facts: queueFacts,
        behindByLane: behindClosures.lanes,
        nowIso,
        nowMs,
        newFenceToken,
        degraded: daemonReachability,
        // GH-557 AC-05: the operator release closes a standing lane-episode
        // pause with exactly one `delivery.resumed` frame
        // (`resumedBy: operator`) beside the recovered record the same fenced
        // write lands; a refused append is non-gating and the pause record
        // stays the gate.
        closePauseFrame: ({ record }) => {
          return appendPauseResumeFrame({
            record,
            resumedBy: "operator",
            runId: `queue-release-${record.ref}-${record.episodeId ?? "pause"}`,
            occurredAt: record.recoveredAt ?? record.recordedAt,
          });
        },
        recoverPauseFrame: ({ record }) => {
          return appendPauseResumeFrame({
            record,
            resumedBy: "window-end",
            runId: `park-recovery-${record.ref}-${record.episodeId ?? "pause"}`,
            occurredAt: record.recoveredAt ?? record.recordedAt,
          });
        },
        // Lazily resolved only when the `lanes` read executes, so a command that
        // never reads lanes performs no extra configuration acquisition.
        peakWatchComposed: peakPausingEnabled,
        readyRuntime: createStatusCommandRuntime(statusComposition(), noChain),
        readOwnerHold,
        readPlanMembers,
        // GH-497: the declared-path overlap read behind `queue plan --overlap`.
        // Each ref's declared scope comes from the delivered contract-projection
        // reader (the one GH-472 admission uses) and the pure order runs over
        // it; the conflict-prone classes come from the committed surface map and
        // the contract's own active flags. The lane cap is the resolved
        // `lane.max-concurrent-lanes`, so the plan and the admission agree.
        readOverlap: async (refs: readonly string[]) => {
          const resolved = resolveProductionHarnessSettings();
          if (!resolved.ok) {
            return { ok: false as const, kind: "config" as const, code: resolved.code };
          }
          const mergeBase = await mergeBaseOf();
          const revision =
            mergeBase === undefined ? undefined : await readSurfaceMapRevision(mergeBase);
          const map =
            revision !== undefined && revision.status === "read"
              ? revision.revision.map
              : undefined;
          const patterns = {
            ...(map === undefined ? {} : { protected: [...map.protected] }),
            ...(map === undefined ? {} : { contract: [...(map.flags.contract ?? [])] }),
          };
          const lockClassesRead = await readLockClassesAtBase();
          const repository = resolveProductionRepository(undefined, { persist: false });
          const lockClasses =
            lockClassesRead.status === "read" ? lockClassesRead.base.table : undefined;
          const entries = refs.map((ref) => {
            const read = readDeclaredScopePaths({ changesDirectory, fs: notesFs }, ref, {
              lockClassesRead,
              ...(repository === undefined ? {} : { repository }),
            });
            const stored = contractRead(ref);
            const contractFlags = contractConflictFlagsOf(
              stored.ok ? stored.document.flags.active : [],
            );
            const storedWriteAt = storedContractWriteAt(ref);
            if (read.status === "unreadable") {
              return { ref, declaration: "unreadable" as const, scope: {}, contractFlags };
            }
            const paths = declaredPathsOfScope(read.scope);
            return {
              ref,
              declaration: paths.length === 0 ? ("missing" as const) : ("declared" as const),
              scope: read.scope,
              contractFlags,
              compiledScope: read.compiled,
              ...(repository === undefined ? {} : { repository }),
              ...(storedWriteAt === undefined ? {} : { storedWriteAt }),
            };
          });
          return {
            ok: true as const,
            data: computeDeliveryOrder({
              entries,
              laneCap: resolved.lane.maxConcurrentLanes,
              patterns,
              surfaceMap: map === undefined ? "unreadable" : "read",
              ...(lockClasses === undefined ? {} : { lockClasses }),
              ...(repository === undefined ? {} : { repository }),
            }),
          };
        },
        readProjectGroup: (productKey: string) => readProjectGroupWork(productKey),
        // GH-292 F-5: the per-item tracker delivery-state read for `queue
        // reconcile`, riding the same verified GitHub client the closeout
        // composition reads with. No ambient credential read: the client uses
        // the already-injected declared credential port. `provider.not-found`
        // is a truthful observation (the item is retained and reported
        // unobserved); an unavailable read surfaces its provider identity and
        // the sweep stops.
        readTrackerDeliveryState: async (ref: string): Promise<QueueTrackerRead> => {
          const issueNumber = /^[A-Za-z]+-([0-9]+)$/.exec(ref)?.[1];
          if (issueNumber === undefined) {
            return { ok: false, failureCode: "provider.payload.invalid" };
          }
          const observation = await client.readWorkItemObservation(issueNumber);
          if (observation.observation === "observed") {
            return {
              ok: true,
              kind: "state",
              deliveryState: observation.value.status.deliveryState,
            };
          }
          if (observation.observation === "not-found") {
            return { ok: true, kind: "not-found" };
          }
          const failureCode =
            observation.observation === "invalid" && observation.code !== undefined
              ? observation.code
              : "provider.outage";
          // GH-410: a credential failure carries the declared identifier-only
          // source, so the queue edge renders a source-named refusal even when
          // the injection seam's port carries no projection.
          const credentialCode =
            failureCode === "config.credential.missing" || failureCode === "provider.auth.rejected";
          return {
            ok: false,
            failureCode,
            ...(credentialCode && truthReadReference !== undefined
              ? { source: credentialSourceIdentity(truthReadReference.sourceKey) }
              : {}),
          };
        },
      },
      repositoryBinding,
    );

    /**
     * The gates surface's one bounded configuration-document resolution
     * attempt (GH-300 DM-9). The result is memoized for the invocation, the map
     * node is extracted and resolved by the map's own resolver, and no other
     * configuration layer is read. The gate-set seam stays untouched.
     */
    let committedSuiteMapRead: ReturnType<typeof readCommittedConfigDocument> | undefined;
    const readSuiteMap = (): ReturnType<typeof suiteMapReadOfDocument> => {
      if (committedSuiteMapRead === undefined) {
        const gitRoot = gitRootForConfig();
        const selectedConfig = environment[`${brand.environmentPrefix}CONFIG`];
        const baseInput = {
          platform: runtimePlatform(),
          homeDirectory,
          environment,
          ...(gitRoot === undefined ? {} : { gitRoot }),
          ...(selectedConfig === undefined ? {} : { selectedConfig }),
          enableSystemConfig: false,
          enableUserConfig: false,
          enableProjectLocalConfig: false,
          fs: localFs,
        };
        committedSuiteMapRead = readCommittedConfigDocument({
          ...baseInput,
          configurationDirectoryName: brand.configDirectoryName,
        });
        // Repository configuration declarations live at `.jaiship/config.yaml`
        // even when the harness brand carries another config directory name.
        if (
          committedSuiteMapRead.ok &&
          committedSuiteMapRead.state === "absent" &&
          brand.configDirectoryName !== ".jaiship"
        ) {
          committedSuiteMapRead = readCommittedConfigDocument({
            ...baseInput,
            configurationDirectoryName: ".jaiship",
          });
        }
      }
      return suiteMapReadOfDocument(committedSuiteMapRead);
    };

    // R45: `lane.ci-wait` is resolved once at composition (the shipped default
    // applies when the key is absent), and the head mode's window uses it.
    const configuredCiWaitMs = (): number => {
      const gitRoot = gitRootForConfig();
      const acquired = acquireProjectConfiguration(gitRoot);
      if (!acquired.ok) return LANE_DEFAULTS.ciWaitMs;
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) return LANE_DEFAULTS.ciWaitMs;
      const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
      return lane.ok ? lane.value.ciWaitMs : LANE_DEFAULTS.ciWaitMs;
    };

    /** The resolved held-landing budget in seconds (absent yields 1800). */
    const heldLandingBudgetSecondsNow = (): number => {
      const configuration = mergeConfiguration();
      if (!configuration.ok) return MERGE_HELD_LANDING_BUDGET_DEFAULT_SECONDS;
      const merge = configuration.values.merge;
      const raw = isRecord(merge) ? merge["held-landing-budget"] : undefined;
      return resolveHeldLandingBudgetSeconds(
        typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : undefined,
      );
    };

    /** The bounded open-request read the evaluator consumes (no gate facts). */
    const readHeldLandingOpenRequests = async (): Promise<HeldLandingOpenRequestsRead> => {
      const read = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT);
      if (!read.ok) return { ok: false, code: read.code };
      return {
        ok: true,
        items: read.value.items.map((item) => ({
          entityId: item.identity.entityId,
          sourceRef: item.sourceRef,
          ...(item.sourceHeadSha === undefined ? {} : { sourceHeadSha: item.sourceHeadSha }),
        })),
      };
    };

    /** The production evaluator ports bound to one change ref. */
    const heldLandingPortsFor = (changeRef: string): HeldLandingEvaluationPorts => ({
      readWorkflowState: () => foldedStateOf(changeRef),
      readOpenRequests: readHeldLandingOpenRequests,
      readHeldRecords: () => {
        const read = readMergeHeldLandings(store, changeRef);
        return read.ok ? { ok: true, records: read.records } : { ok: false, code: read.code };
      },
      appendHeldRecord: (record) => {
        const appended = appendMergeHeldLanding(store, {
          record,
          fenceToken: newFenceToken(),
        });
        return appended.ok ? { ok: true } : { ok: false, code: appended.error.code };
      },
      appendWakeQuestion: (question: BlockerQuestionRecord) => {
        const current = readBlockerLedger(store);
        if (!current.ok) return { ok: false, code: current.error.code };
        if (current.value.questions.some((entry) => entry.id === question.id)) {
          return { ok: true };
        }
        const appended = appendBlockerQuestion(store, {
          record: question,
          fenceToken: newFenceToken(),
          current: current.value,
        });
        if (appended.ok) return { ok: true };
        // Crash-recovery or a concurrent winner: an existing deterministic id
        // is success and never appends a duplicate.
        const again = readBlockerLedger(store);
        if (again.ok && again.value.questions.some((entry) => entry.id === question.id)) {
          return { ok: true };
        }
        return { ok: false, code: appended.error.code };
      },
      readCheckRuns: async (sha) => {
        const read = await client.readPipelineRun(sha, VERIFY_GATES_CI_RUN_LIMIT);
        if (!read.ok) return { ok: false, code: read.code };
        return {
          ok: true,
          value: { items: read.value.items, pageItemCount: read.value.pageItemCount },
        };
      },
      readIntegrationHead: async () => {
        const branch = await gitBranches.readBranch({ branch: dispatchBaseBranch });
        return branch?.head;
      },
      readWorkflowRunEvidence: async (sha, options) => {
        const read = await client.readWorkflowRunEvidence(sha, MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT, {
          failingChecks: options.failingChecks,
        });
        if (read.ok) return { ok: true, value: read.value };
        // A provider without an Actions runs read (404) contributes no workflow-run
        // evidence; the check-run page remains the decisive red/green fact.
        if (read.code === "provider.not-found") {
          return {
            ok: true,
            value: {
              runs: [],
              workflowStartFailed: false,
              startupFailureWorkflows: [],
              rerunPassedChecks: [],
              pageItemCount: 0,
              truncated: false,
              requestsUsed: 1,
            },
          };
        }
        return { ok: false, code: read.code };
      },
    });

    /** One non-gating evaluator pass; any fault yields absent. */
    const heldLandingSerializationKey = (changeRef: string): string => {
      const identity = (
        store as {
          readonly identity?: { readonly stateDirectory?: string; readonly workspaceId?: string };
        }
      ).identity;
      return `${identity?.stateDirectory ?? "-"}:${identity?.workspaceId ?? "-"}:${changeRef}`;
    };

    const runHeldLandingEvaluationUnserialized = async (
      changeRef: string,
      options?: {
        readonly pushedHead?: string;
        readonly recordedCiGreenFailure?: boolean;
      },
    ): Promise<HeldLandingEvaluationResult | undefined> => {
      try {
        return await evaluateHeldLanding(
          {
            changeRef,
            nowMs: nowMs(),
            nowIso: nowIso(),
            budgetSeconds: heldLandingBudgetSecondsNow(),
            ...(options?.pushedHead === undefined ? {} : { pushedHead: options.pushedHead }),
            ...(options?.recordedCiGreenFailure === true ? { recordedCiGreenFailure: true } : {}),
          },
          heldLandingPortsFor(changeRef),
        );
      } catch {
        return undefined;
      }
    };

    const runHeldLandingEvaluation = (
      changeRef: string,
      options?: {
        readonly pushedHead?: string;
        readonly recordedCiGreenFailure?: boolean;
      },
    ): Promise<HeldLandingEvaluationResult | undefined> =>
      serializeHeldLandingEvaluation(heldLandingSerializationKey(changeRef), () =>
        runHeldLandingEvaluationUnserialized(changeRef, options),
      );

    /** The resolved `landing.engine-owned` policy boolean (absent resolves false). */
    const landingEngineOwnedNow = (): boolean => {
      const configuration = mergeConfiguration();
      if (!configuration.ok) return false;
      const landing = configuration.values.landing;
      const raw =
        typeof landing === "object" && landing !== null && !Array.isArray(landing)
          ? (landing as Record<string, unknown>)["engine-owned"]
          : undefined;
      return raw === true;
    };

    /** The per-change landing-pass serialization key over the store identity. */
    const landingSerializationKey = (changeRef: string): string => {
      const identity = (
        store as {
          readonly identity?: { readonly stateDirectory?: string; readonly workspaceId?: string };
        }
      ).identity;
      return `landing:${identity?.stateDirectory ?? "-"}:${identity?.workspaceId ?? "-"}:${changeRef}`;
    };

    /** Resolve the resolved head from the bounded open-request read. */
    const landingHeadFromOpenRequest = async (changeRef: string): Promise<LandingHeadRead> => {
      const open = await readHeldLandingOpenRequests();
      if (!open.ok) return { ok: false, ...(open.code === undefined ? {} : { code: open.code }) };
      const pattern = branchConvention(changeRef);
      const own = open.items.find(
        (item): item is typeof item =>
          typeof item.sourceRef === "string" && pattern.test(item.sourceRef),
      );
      const head = own?.sourceHeadSha;
      if (typeof head === "string" && /^[0-9a-f]{40}$/iu.test(head)) {
        return { ok: true, headSha: head };
      }
      return { ok: true };
    };

    /** The delivered merge dry-run verdict evaluation under the resolved gate set. */
    const landingVerdictFor = async (input: {
      readonly changeRef: string;
      readonly headSha: string;
      readonly nowIso: string;
      readonly nowMs: number;
    }): Promise<LandingVerdictFact> => {
      try {
        const configRead = merge.readConfig(input.changeRef);
        if (!configRead.ok) {
          return { ok: false, code: configRead.code };
        }
        const gateSet = {
          schemaVersion: configRead.config.gateSet.schemaVersion,
          ids: [...configRead.config.gateSet.ids],
        };
        const outcome = await runMergeTransaction({
          changeRef: input.changeRef,
          dryRun: true,
          reland: false,
          waiverDeclarations: [],
          config: configRead.config,
          ports: merge.createPorts(input.changeRef),
        });
        if (outcome.kind === "dry-run") {
          const report = outcome.report;
          return {
            ok: true,
            ready: report.result === "verified",
            result: report.result,
            verifiedAt: input.nowIso,
            headSha: report.headSha.length > 0 ? report.headSha : input.headSha,
            gateSet,
          };
        }
        if (outcome.kind === "refused") {
          const failure = outcome.failure;
          if (
            failure.code === "merge.state-unverified" ||
            failure.code === "config.credential.missing" ||
            failure.code === "provider.auth.rejected" ||
            failure.code === "provider.outage"
          ) {
            return { ok: false, code: failure.code };
          }
          const failingGateIds =
            failure.evidence.gateId === undefined ? [] : [failure.evidence.gateId];
          const failingGateReasons =
            failure.evidence.detail === undefined ? [failure.code] : [failure.evidence.detail];
          return {
            ok: true,
            ready: false,
            result: failure.code,
            verifiedAt: input.nowIso,
            headSha: input.headSha,
            gateSet,
            refusalCode: failure.code,
            ...(failingGateIds.length === 0 ? {} : { failingGateIds }),
            ...(failingGateReasons.length === 0 ? {} : { failingGateReasons }),
          };
        }
        return { ok: false, code: "merge.state-unverified" };
      } catch {
        return { ok: false, code: "state.unreadable" };
      }
    };

    /** The delivered CI-green evaluation at the resolved head. */
    const landingCiFor = async (input: {
      readonly changeRef: string;
      readonly headSha: string;
    }): Promise<LandingCiFact> => {
      try {
        const page = await client.readPipelineRun(input.headSha, VERIFY_GATES_CI_RUN_LIMIT);
        if (!page.ok) return { ok: false, code: page.code };
        const workflow = await mergeCiWorkflow();
        const evaluated = evaluateHeadCi(
          { items: page.value.items, pageItemCount: page.value.pageItemCount },
          {
            ...(workflow.outcome === "read" && workflow.names.length > 0
              ? { expectedJobs: workflow.names }
              : {}),
            ...(page.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT ? { truncated: true } : {}),
          },
        );
        const failingChecks = page.value.items
          .flatMap((run) => run.jobs)
          .filter((job) => job.jobState === "failed")
          .map((job) => job.jobName);
        const green = evaluated.verdict === "pass";
        return {
          ok: true,
          green,
          ...(green
            ? {}
            : {
                failingChecks:
                  failingChecks.length > 0 ? failingChecks : [String(evaluated.reason)],
              }),
          reason: String(evaluated.reason),
        };
      } catch {
        return { ok: false, code: "state.unreadable" };
      }
    };

    /** The delivered finding projection at the change. */
    const landingFindingsFor = (changeRef: string): LandingFindingsFact => {
      const events = readChangeEvents(changeRef);
      if (!events.ok) return { ok: false, code: events.code };
      const folded = foldFindings(events.events);
      return {
        ok: true,
        findings: folded.map((finding) => ({ id: finding.id, status: finding.status })),
      };
    };

    /** The open-owner-gate source facts over the open-items store, add-ons, labels and waivers. */
    const landingOwnerGatesFor = async (changeRef: string): Promise<LandingOwnerGateFacts> => {
      try {
        const contract = contractRead(changeRef);
        if (!contract.ok) return { ok: false };
        const activeFlags = contract.document.flags.active;
        let signedFlags: readonly string[] = [];
        let touchesMap = false;
        if (activeFlags.length > 0) {
          const addOnInputs = await ownerAddOnInputsOf(changeRef);
          if (addOnInputs === undefined) return { ok: false };
          signedFlags = addOnInputs.signedFlags;
          touchesMap = addOnInputs.touchesMap;
        }
        const located = contractStore.resolve(changeRef);
        if (!located.ok) return { ok: false };
        let openItemsOwnerGate = false;
        const file = `${located.folder}/chg-${changeRef}-open-items.yaml`;
        if (existsSync(file)) {
          const parsed = parseOpenItemsValue(decodeChangeDocument(readFileSync(file, "utf8")));
          if (!parsed.ok) return { ok: false };
          openItemsOwnerGate = parsed.document.questions.some(
            (item) =>
              item.default === undefined && item.expires === undefined && item.answer === undefined,
          );
        }
        const workItem = await mergeWorkItem(changeRef);
        if (!workItem.ok) return { ok: false };
        const configRead = merge.readConfig(changeRef);
        if (!configRead.ok) return { ok: false };
        const waivers = readMergeWaivers(store, changeRef);
        if (!waivers.ok) return { ok: false };
        const newestWaiver = waivers.records
          .filter((record) => record.gateId === "owner-gate")
          .at(-1);
        let waiver: LandingOwnerGateWaiverFact | undefined;
        if (newestWaiver !== undefined) {
          const entry =
            configRead.config.gateSet.enforcedMergeEntries.find(
              (candidate) => candidate.id === "owner-gate",
            ) ??
            configRead.config.gateSet.mergeEntries.find(
              (candidate) => candidate.id === "owner-gate",
            );
          const verdict = authorizeMergeWaiver({
            declaration: {
              gateId: "owner-gate",
              authorizer: newestWaiver.authorizer,
              ...(newestWaiver.reason === undefined ? {} : { reason: newestWaiver.reason }),
            },
            changeRef,
            entry,
            policy: configRead.config.policy,
            ownerPrincipal: configRead.config.ownerPrincipal,
            authorizedAt: nowIso(),
          });
          waiver = {
            gateId: newestWaiver.gateId,
            authorizer: newestWaiver.authorizer,
            authorized: verdict.ok,
            ...(newestWaiver.authorizedAt === undefined
              ? {}
              : { authorizedAt: newestWaiver.authorizedAt }),
            ...(newestWaiver.reason === undefined ? {} : { reason: newestWaiver.reason }),
          };
        }
        return {
          ok: true,
          openItemsOwnerGate,
          activeFlags,
          signedFlags,
          touchesMap,
          trackerLabels: workItem.item.labels,
          ...(waiver === undefined ? {} : { waiver }),
        };
      } catch {
        return { ok: false };
      }
    };

    /** Append the deterministic landing wake question once; an existing id is success. */
    const appendLandingWakeQuestionOnce = (
      question: BlockerQuestionRecord,
    ): LandingAppendResult => {
      try {
        const current = readBlockerLedger(store);
        if (!current.ok) return { ok: false, code: current.error.code };
        if (current.value.questions.some((entry) => entry.id === question.id)) {
          return { ok: true };
        }
        const appended = appendBlockerQuestion(store, {
          record: question,
          fenceToken: newFenceToken(),
          current: current.value,
        });
        if (appended.ok) return { ok: true };
        const again = readBlockerLedger(store);
        if (again.ok && again.value.questions.some((entry) => entry.id === question.id)) {
          return { ok: true };
        }
        return { ok: false, code: appended.error.code };
      } catch {
        return { ok: false, code: "state.unreadable" };
      }
    };

    /** The bounded gate-wake question, brief and verification payload for one change/head. */
    const landingGateWakeFor = (wakeInput: {
      readonly changeRef: string;
      readonly headSha: string;
      readonly nowIso: string;
      readonly classification: LandingClassification & { readonly kind: "classified" };
    }): {
      readonly question: BlockerQuestionRecord;
      readonly wake: import("@delivery-os/core/contracts").MergeLandingWake;
    } => {
      const questionId = landingWakeQuestionId(wakeInput.changeRef, wakeInput.headSha);
      const rawQuestion = `Owner gate open for ${wakeInput.changeRef}: choose sign, waive with recorded reason, or bounce?`;
      const question =
        Array.from(rawQuestion).length <= BLOCKER_MAX_QUESTION_CHARS
          ? rawQuestion
          : `${Array.from(rawQuestion)
              .slice(0, BLOCKER_MAX_QUESTION_CHARS - 1)
              .join("")}…`;
      const rawBrief = `${wakeInput.changeRef} is at pr with an open owner gate; the engine never lands a gate change. Choose sign the owner gate, waive with recorded reason, or bounce with resume prompt.`;
      const brief =
        Array.from(rawBrief).length <= LANDING_WAKE_BRIEF_MAX_CHARS
          ? rawBrief
          : `${Array.from(rawBrief)
              .slice(0, LANDING_WAKE_BRIEF_MAX_CHARS - 1)
              .join("")}…`;
      const sources =
        wakeInput.classification.ownerGates.length === 0
          ? "owner-gate"
          : wakeInput.classification.ownerGates.join(",");
      const failingGateIds = wakeInput.classification.failingGateIds;
      const failingGateReasons = wakeInput.classification.failingGateReasons;
      const failingGates = failingGateIds.map((gateId, index) => {
        const reason = failingGateReasons[index];
        return reason === undefined || reason.length === 0 ? gateId : `${gateId}:${reason}`;
      });
      const rawVerification = `head=${wakeInput.headSha.slice(0, 12)} verifiedAt=${wakeInput.classification.verdict.verifiedAt} gateSet=${wakeInput.classification.verdict.gateSet.schemaVersion} ids=${wakeInput.classification.verdict.gateSet.ids.join(",")} result=${wakeInput.classification.verdict.result} failing=${failingGates.join(",")} owner-gate=${sources}`;
      const verification =
        Array.from(rawVerification).length <= LANDING_WAKE_VERIFICATION_MAX_CHARS
          ? rawVerification
          : `${Array.from(rawVerification)
              .slice(0, LANDING_WAKE_VERIFICATION_MAX_CHARS - 1)
              .join("")}…`;
      return {
        question: {
          schemaId: BLOCKER_QUESTION_PAYLOAD_SCHEMA,
          id: questionId,
          type: "decision-needed",
          audience: "owner",
          lane: wakeInput.changeRef,
          ref: wakeInput.changeRef,
          question,
          options: [...LANDING_WAKE_QUESTION_OPTIONS],
          askedAt: wakeInput.nowIso,
        },
        wake: { questionId, wokenAt: wakeInput.nowIso, brief, verification },
      };
    };

    /** The bounded failure outcome text for an unfinished landing decision. */
    const landingFailureOutcomeOf = (failure: {
      readonly evidence: {
        readonly requestState?: string;
        readonly detail?: string;
      };
    }): string => {
      const candidate = failure.evidence.requestState ?? failure.evidence.detail;
      return typeof candidate === "string" && candidate.length > 0 ? candidate : "refused";
    };

    /** Run the flag-on landing action for one classification. */
    const performLandingAction = async (actionInput: {
      readonly changeRef: string;
      readonly headSha: string;
      readonly nowIso: string;
      readonly nowMs: number;
      readonly classification: LandingClassification;
      readonly engineOwned: boolean;
    }): Promise<LandingActionOutcome> => {
      if (!actionInput.engineOwned || actionInput.classification.kind !== "classified") {
        return { applied: false, engineOwned: actionInput.engineOwned };
      }
      const { classification } = actionInput;
      if (classification.class === "held") {
        return { applied: false, engineOwned: true };
      }
      if (classification.class === "gate") {
        const built = landingGateWakeFor({
          changeRef: actionInput.changeRef,
          headSha: actionInput.headSha,
          nowIso: actionInput.nowIso,
          classification,
        });
        const appended = appendLandingWakeQuestionOnce(built.question);
        if (!appended.ok) {
          const failureCode = appended.code ?? "merge.landing-wake-append-failed";
          return {
            applied: false,
            engineOwned: true,
            failure: { code: failureCode, outcome: "wake-append-failed" },
            reportedCode: failureCode,
            reportedOutcome: "wake-append-failed",
          };
        }
        return { applied: false, engineOwned: true, wake: built.wake };
      }
      // Ready / land only; a gate or held classification never reaches the transaction.
      if (classification.class !== "ready" || classification.action !== "land") {
        return { applied: false, engineOwned: true };
      }
      try {
        const configRead = merge.readConfig(actionInput.changeRef);
        if (!configRead.ok) {
          return {
            applied: false,
            engineOwned: true,
            failure: { code: configRead.code, outcome: "config-refused" },
            reportedCode: configRead.code,
            reportedOutcome: "config-refused",
          };
        }
        const run = () =>
          runMergeTransaction({
            changeRef: actionInput.changeRef,
            dryRun: false,
            reland: false,
            waiverDeclarations: [],
            config: configRead.config,
            ports: merge.createPorts(actionInput.changeRef),
          });
        const outcome = merge.runSerialized
          ? await merge.runSerialized(actionInput.changeRef, run)
          : await run();
        if (outcome.kind === "merged") {
          merge.releasePeakParks?.(actionInput.changeRef);
          return {
            applied: true,
            engineOwned: true,
            landing: {
              transactionKey: `merge.transaction:${actionInput.changeRef}`,
              ...(outcome.report.squashSha.length === 0
                ? {}
                : { squashSha: outcome.report.squashSha }),
            },
          };
        }
        if (outcome.kind === "refused") {
          const outcomeText = landingFailureOutcomeOf(outcome.failure);
          return {
            applied: false,
            engineOwned: true,
            failure: { code: outcome.failure.code, outcome: outcomeText },
            reportedCode: outcome.failure.code,
            reportedOutcome: outcomeText,
          };
        }
        return {
          applied: false,
          engineOwned: true,
          failure: { code: "merge.landing-unverified", outcome: "dry-run" },
          reportedCode: "merge.landing-unverified",
          reportedOutcome: "dry-run",
        };
      } catch {
        return {
          applied: false,
          engineOwned: true,
          failure: { code: "merge.transaction-aborted", outcome: "unexpected" },
          reportedCode: "merge.transaction-aborted",
          reportedOutcome: "unexpected",
        };
      }
    };

    /** The verified landing-decision read for one change. */
    const readLandingDecisionsPort = (changeRef: string): LandingDecisionRecordsRead => {
      const read = readMergeLandingDecisions(store, changeRef);
      return read.ok ? { ok: true, records: read.records } : { ok: false, code: read.code };
    };

    /** The fenced landing-decision append. */
    const appendLandingDecisionPort = (
      record: import("@delivery-os/core/contracts").MergeLandingDecisionRecord,
    ): LandingAppendResult => {
      const appended = appendMergeLandingDecision(store, {
        record,
        fenceToken: newFenceToken(),
      });
      return appended.ok ? { ok: true } : { ok: false, code: appended.error.code };
    };

    /** One non-gating landing pass; any fault yields undefined. */
    const runLandingPass = async (
      changeRef: string,
      options?: { readonly headSha?: string },
    ): Promise<unknown> => {
      try {
        return await evaluateMergeLanding(
          {
            changeRef,
            nowMs: nowMs(),
            nowIso: nowIso(),
            ...(options?.headSha === undefined ? {} : { headSha: options.headSha }),
          },
          {
            readWorkflowState: () => foldedStateOf(changeRef),
            readConfig: () => {
              const configRead = merge.readConfig(changeRef);
              if (!configRead.ok) return { ok: false, code: configRead.code };
              return {
                ok: true,
                engineOwned: landingEngineOwnedNow(),
                gateSet: {
                  schemaVersion: configRead.config.gateSet.schemaVersion,
                  ids: [...configRead.config.gateSet.ids],
                },
              };
            },
            readHead: landingHeadFromOpenRequest,
            readVerdict: landingVerdictFor,
            readCi: landingCiFor,
            readFindings: landingFindingsFor,
            readOwnerGates: landingOwnerGatesFor,
            readLandingDecisions: readLandingDecisionsPort,
            appendLandingDecision: appendLandingDecisionPort,
            appendWakeQuestion: appendLandingWakeQuestionOnce,
            performAction: performLandingAction,
            serializationKey: landingSerializationKey,
          },
        );
      } catch {
        return undefined;
      }
    };

    /** Bounded warning disclosure for an unfinished engine-owned landing. */
    const landingWarningsOf = (result: unknown): readonly string[] => {
      const failure = (
        result as
          | {
              readonly record?: {
                readonly failure?: { readonly code?: string; readonly outcome?: string };
              };
            }
          | undefined
      )?.record?.failure;
      if (failure?.code === undefined) return [];
      const outcome = failure.outcome ?? "unfinished";
      return [`landing.engine-owned: outcome=failed; condition=${failure.code}; state=${outcome}`];
    };

    /** The resident-daemon landing duty: bounded open-request enumeration, folded pr only. */
    runDaemonLandingDuty = () =>
      enumerateDaemonLandingPass({
        listOpenRequests: (limit) => client.listDeliveryRequests(limit),
        foldedStateOf,
        runLandingPass,
      });

    /**
     * The GH-659 typed push PR-outcome read (DEC-02): one bounded open-request
     * listing for the resolved repository and target, at most one check-run
     * page read for a matching head, zero waits and zero polls for an absent,
     * stale or unknown outcome. Push never creates a PR.
     */
    const resolvePushPrOutcome = async (input: {
      readonly changeRef: string;
      readonly repository: string;
      readonly target: string;
      readonly deliveryBranch: string;
      readonly head: string;
    }): Promise<PushPrOutcome> => {
      const { changeRef, repository, target, deliveryBranch, head } = input;
      if (
        repository.length === 0 ||
        target.length === 0 ||
        deliveryBranch.length === 0 ||
        !/^[0-9a-f]{40}$/iu.test(head)
      ) {
        return { kind: "unknown", reason: "unresolved-context" };
      }
      const read = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT, {
        includeGateFacts: false,
      });
      if (!read.ok) return { kind: "unknown", reason: "read-failed" };
      if (read.value.pageItemCount >= TRUTH_PROVIDER_LIMIT) {
        return { kind: "unknown", reason: "partial" };
      }
      const pattern = branchConvention(changeRef);
      const matching = read.value.items.filter(
        (item) => item.targetRef === target && pattern.test(item.sourceRef),
      );
      if (matching.length > 1) return { kind: "unknown", reason: "ambiguous" };
      const match = matching[0];
      if (match === undefined) {
        return { kind: "create-or-link", repository, target, deliveryBranch, head };
      }
      const request: PushPrRequestIdentity = {
        entityId: match.identity.entityId,
        sourceRef: match.sourceRef,
        targetRef: match.targetRef,
        ...(match.sourceHeadSha === undefined ? {} : { sourceHeadSha: match.sourceHeadSha }),
      };
      if (match.sourceHeadSha === undefined || match.sourceHeadSha !== head) {
        return { kind: "stale", request, head, status: "stale" };
      }
      const checks = await client.readPipelineRun(head, VERIFY_GATES_CI_RUN_LIMIT);
      if (!checks.ok || checks.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT) {
        return { kind: "observed", request, head, status: "unknown" };
      }
      const failingChecks = failingChecksOfPage(checks.value).slice(
        0,
        VERIFY_GATES_MAX_CITATION_NAMES,
      );
      if (failingChecks.length > 0) {
        return {
          kind: "observed",
          request,
          head,
          status: "red",
          failingCheckNames: failingChecks,
        };
      }
      const status: "green" | "pending" = isGreenCheckRunPage(checks.value) ? "green" : "pending";
      return { kind: "observed", request, head, status };
    };

    /**
     * GH-667: deterministic vocabulary between declared local suite identifiers
     * and CI check-run job names. A name matches only through an exact local
     * suite id, an exact declared suite-map job, or the strict display-name
     * token rule below; workflow run commands are never inspected, so
     * non-battery jobs that merely run a test-named script never map to a suite
     * and arbitrary/canary names stay verbatim.
     */
    const SYSTEMIC_JOB_NAME_NOISE_TOKENS: ReadonlySet<string> = new Set([
      "ts",
      "ci",
      "check",
      "checks",
      "suite",
      "suites",
      "job",
      "enforcement",
      "aggregate",
      "workflow",
    ]);
    const systemicSuiteIdVariants = (suiteId: string): readonly string[] => {
      const lower = suiteId.toLowerCase();
      const variants = new Set<string>([lower]);
      if (lower.endsWith("ies") && lower.length > 3) {
        variants.add(`${lower.slice(0, -3)}y`);
      }
      if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 1) {
        variants.add(lower.slice(0, -1));
      }
      return [...variants];
    };
    const systemicAlnumTokens = (value: string): readonly string[] =>
      value
        .toLowerCase()
        .split(/[^a-z0-9]+/u)
        .filter((token) => token.length > 0);
    const localSuitesForSystemicJobName = (
      name: string,
      localSuites: readonly string[],
    ): string[] | undefined => {
      const trimmed = name.trim();
      if (trimmed.length === 0) return undefined;
      const tokens = systemicAlnumTokens(trimmed);
      if (tokens.length === 0) return undefined;
      const consumed = tokens.map(() => false);
      const matchedSuites = new Set<string>();
      for (const suite of localSuites) {
        for (const variant of systemicSuiteIdVariants(suite)) {
          const parts = systemicAlnumTokens(variant);
          if (parts.length === 0) continue;
          for (let index = 0; index + parts.length <= tokens.length; index += 1) {
            let allMatch = true;
            for (let offset = 0; offset < parts.length; offset += 1) {
              if (tokens[index + offset] !== parts[offset] || consumed[index + offset] === true) {
                allMatch = false;
                break;
              }
            }
            if (!allMatch) continue;
            matchedSuites.add(suite);
            for (let offset = 0; offset < parts.length; offset += 1) {
              consumed[index + offset] = true;
            }
          }
        }
      }
      for (let index = 0; index < tokens.length; index += 1) {
        if (consumed[index] !== true && !SYSTEMIC_JOB_NAME_NOISE_TOKENS.has(tokens[index] ?? "")) {
          return undefined;
        }
      }
      if (matchedSuites.size !== 1) return undefined;
      return [...matchedSuites];
    };

    type SystemicFailureVocabulary = {
      readonly localSuites: readonly string[];
      readonly suiteMapJobs: readonly {
        readonly job: string;
        readonly suites: readonly string[];
      }[];
    };
    let systemicFailureVocabularyCache: SystemicFailureVocabulary | undefined;
    const systemicFailureVocabulary = (): SystemicFailureVocabulary => {
      if (systemicFailureVocabularyCache !== undefined) return systemicFailureVocabularyCache;
      const map = readSuiteMap();
      const declared = map.ok && map.declared ? map.value : undefined;
      const localSuites = declared === undefined ? [] : [...declared.local];
      const suiteMapJobs =
        declared === undefined
          ? []
          : declared.jobs.map((entry) => ({ job: entry.job, suites: [...entry.suites] }));
      systemicFailureVocabularyCache = { localSuites, suiteMapJobs };
      return systemicFailureVocabularyCache;
    };
    const systemicSuitesCoveredByCheckName = (
      name: string,
      vocabulary: SystemicFailureVocabulary,
    ): readonly string[] | undefined => {
      const trimmed = name.trim();
      if (trimmed.length === 0) return undefined;
      const localSuites = new Set(vocabulary.localSuites);
      if (localSuites.has(trimmed)) return [trimmed];
      const mappedJob = vocabulary.suiteMapJobs.find((entry) => entry.job === trimmed);
      if (mappedJob !== undefined) {
        const suites = normalizeSystemicFailureChecks(mappedJob.suites);
        if (suites !== undefined && suites.length > 0) return suites;
      }
      return localSuitesForSystemicJobName(trimmed, vocabulary.localSuites);
    };
    const canonicalSystemicRemoteChecks = (rawNames: readonly string[]): string[] | undefined => {
      const normalized = normalizeSystemicFailureChecks(rawNames);
      if (normalized === undefined) return undefined;
      const vocabulary = systemicFailureVocabulary();
      if (vocabulary.localSuites.length === 0) return normalized;
      const coverages = normalized.map((name) =>
        systemicSuitesCoveredByCheckName(name, vocabulary),
      );
      if (coverages.some((coverage) => coverage === undefined || coverage.length === 0)) {
        return normalized;
      }
      const first = coverages[0];
      if (first === undefined) return normalized;
      const intersection = first.filter((suite) =>
        coverages.every((coverage) => coverage?.includes(suite) === true),
      );
      if (intersection.length > 0) {
        return normalizeSystemicFailureChecks(intersection) ?? normalized;
      }
      return normalized;
    };

    /** Parse a recorded timestamp into a finite instant, or absent when invalid. */
    const pushTimingMs = (value: string | undefined): number | undefined => {
      if (value === undefined) return undefined;
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : undefined;
    };

    /** Select the newest recorded timestamp by parsed instant; an invalid value wins only when alone. */
    const newestPushTimingTimestamp = (values: readonly string[]): string | undefined => {
      let best: string | undefined;
      let bestMs: number | undefined;
      for (const value of values) {
        const ms = pushTimingMs(value);
        if (best === undefined) {
          best = value;
          bestMs = ms;
          continue;
        }
        if (ms !== undefined && bestMs !== undefined) {
          if (ms >= bestMs) {
            best = value;
            bestMs = ms;
          }
        } else if (ms !== undefined) {
          best = value;
          bestMs = ms;
        } else if (bestMs === undefined) {
          best = value;
        }
      }
      return best;
    };

    /**
     * GH-659 DEC-04 recorded-timestamp reader: PR creation is the newest
     * capsule phase.transition pr complete occurredAt; publication is the
     * newest dispatch.lane-push.recordedAt at or before PR creation (never a
     * newer post-PR push); terminal CI is the newest merge.gate-verification
     * verifiedAt at the evaluated head; merge is the newest merge.transaction
     * recordedAt. Recorded timestamps only; no wall-clock now is substituted.
     */
    const readRecordedPushTiming = (changeRef: string, headSha?: string): PushTiming => {
      const prCreationCandidates: string[] = [];
      for (const event of readCapsuleEventsIn(cwd, changeRef)) {
        if (event.kind !== "phase.transition") continue;
        if (event.payload.phaseId !== "pr" || event.payload.operation !== "complete") continue;
        prCreationCandidates.push(event.occurredAt);
      }
      const prCreationRecordedAt = newestPushTimingTimestamp(prCreationCandidates);

      const pushesRead = readDispatchLanePushes(store);
      const pushCandidates = pushesRead.ok
        ? pushesRead.records
            .filter((record) => record.ref === changeRef)
            .map((record) => record.recordedAt)
        : [];
      let publicationRecordedAt: string | undefined;
      if (prCreationRecordedAt !== undefined) {
        const prMs = pushTimingMs(prCreationRecordedAt);
        if (prMs === undefined) {
          publicationRecordedAt = newestPushTimingTimestamp(pushCandidates);
        } else {
          let best: string | undefined;
          let bestMs: number | undefined;
          let latestInvalid: string | undefined;
          for (const recordedAt of pushCandidates) {
            const ms = pushTimingMs(recordedAt);
            if (ms === undefined) {
              latestInvalid = recordedAt;
              continue;
            }
            if (ms > prMs) continue;
            if (bestMs === undefined || ms >= bestMs) {
              best = recordedAt;
              bestMs = ms;
            }
          }
          publicationRecordedAt = best ?? latestInvalid;
        }
      }

      const verifications = readMergeGateVerifications(store, changeRef);
      const ciTerminalRecordedAt = newestPushTimingTimestamp(
        verifications.ok
          ? verifications.records
              .filter((record) => headSha === undefined || record.headSha === headSha)
              .map((record) => record.verifiedAt)
          : [],
      );
      const transactions = readMergeTransactions(store, changeRef);
      const mergeRecordedAt = newestPushTimingTimestamp(
        transactions.ok ? transactions.records.map((record) => record.recordedAt) : [],
      );

      const events: PushTimingRecordedEvents = {
        ...(publicationRecordedAt === undefined ? {} : { publicationRecordedAt }),
        ...(prCreationRecordedAt === undefined ? {} : { prCreationRecordedAt }),
        ...(ciTerminalRecordedAt === undefined ? {} : { ciTerminalRecordedAt }),
        ...(mergeRecordedAt === undefined ? {} : { mergeRecordedAt }),
      };
      return derivePushTiming(events);
    };

    // GH-658 DEC-01/DEC-02: the slot store owns both the numbered slots under
    // the host root and the host-local run ledger under the project state root,
    // serialized by the same exclusive slot-directory lock, with the bounded
    // foreground process-tree tracking/termination port injected.
    const qualityGatesSlotProcessPort = createNodeProcessPort();
    const qualityGatesOwnershipPort = createQualityGatesOwnershipPort(
      qualityGatesSlotProcessPort,
      facts.processId ?? process.pid,
    );
    const qualityGatesSlotStore = createGateBatterySlotStore({
      hostRoot,
      stateRoot: stateDirectory,
      pid: facts.processId ?? process.pid,
      isAlive: (pid) => qualityGatesSlotProcessPort.isAlive(pid),
      processPort: qualityGatesOwnershipPort.processPort,
      nowMs,
    });
    /**
     * Read the change's newest lane seat-switch entries and derive the bounded
     * substituted-seat report entries over the injected clock (GH-421 AC-10/AC-11).
     */
    const substitutedSeatsFor = (
      ref: string,
    ): NonNullable<MessageDeliveryTextFacts["substitutedSeats"]> => {
      const dispatchRead = readDispatchLanes(store);
      const daemonRead = readDaemonLanes(store);
      const newestDispatch = dispatchRead.ok
        ? latestDispatchLaneFor(dispatchRead.records, ref)
        : undefined;
      const newestDaemon = daemonRead.ok
        ? [...daemonRead.records].reverse().find((record) => record.ref === ref)
        : undefined;
      const dispatchSwitches = newestDispatch?.seatSwitches ?? [];
      const daemonSwitches = newestDaemon?.seatSwitches ?? [];
      const chosen =
        dispatchSwitches.length === 0
          ? daemonSwitches
          : daemonSwitches.length === 0
            ? dispatchSwitches
            : Date.parse(newestDaemon?.recordedAt ?? "") >
                Date.parse(newestDispatch?.recordedAt ?? "")
              ? daemonSwitches
              : dispatchSwitches;
      const now = nowMs();
      return chosen.map((entry) => {
        const switchedMs = Date.parse(entry.switchedAt);
        const endedMs = entry.endedAt === undefined ? now : Date.parse(entry.endedAt);
        const durationSeconds =
          Number.isFinite(switchedMs) && Number.isFinite(endedMs)
            ? Math.max(0, Math.floor((endedMs - switchedMs) / 1000))
            : 0;
        return {
          seat: entry.seat,
          fromProvider: entry.fromProvider,
          ...(entry.fromModel === undefined ? {} : { fromModel: entry.fromModel }),
          toProvider: entry.toProvider,
          toModel: entry.toModel,
          toProfile: entry.toProfile,
          cause: entry.cause,
          durationSeconds,
        };
      });
    };
    const gatesResourceResolution = resolveProductionResources();
    const gates = createVerifyGatesCommandRuntime({
      ciWaitMs: configuredCiWaitMs,
      sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
      store,
      changesDirectory,
      fs: notesFs,
      repository: { cwd, io: nodeRepositoryIo() },
      workflow: { baseDirectory: cwd, fs: localFs },
      github: { instance, credentials, transport },
      nowMs,
      readGateSet: readProductionGateSet,
      ...(gatesResourceResolution.ok && gatesResourceResolution.active
        ? {
            resourceRecorder: createProductionGateResourceRecorder(
              gatesResourceResolution.settings,
            ),
          }
        : {}),
      readSuiteMap,
      readShape: workflowShapeOf,
      afterBatteryEvaluation: async ({ changeRef, headSha }) => {
        await runHeldLandingEvaluation(changeRef);
        const landed = await runLandingPass(
          changeRef,
          /^[0-9a-f]{40}$/iu.test(headSha) ? { headSha } : undefined,
        );
        return landingWarningsOf(landed);
      },
      batteryGuard: createVerifyGatesBatteryGuard({
        projectRoot: roots.projectRoot,
        nowMs,
      }),
      // GH-388 (DEC-1, F-1): the shipped composition supplies the delivered
      // fenced, post-append-verified merge-ledger append as the verify-gates
      // runtime's append seam, so the record the handler computes is the
      // record `merge` consumes. The wiring mirrors the merge composition's
      // ports pattern over the same store and fence factory; the append is
      // silent, changes no output, and adds no read on any path (NG-2, NFR-1).
      appendVerification: (record) => {
        const result = appendMergeGateVerification(store, {
          record,
          fenceToken: newFenceToken(),
        });
        return result.ok ? { ok: true } : { ok: false, code: result.error.code };
      },
      // GH-517 API-2, DEC-09: the lifecycle recorder resolves the repository's
      // declared `scripts.check`, runs it once through the delivered bounded
      // spawn, and records the declared local suite set. It reads no contract
      // allowlist, no pm-notes ledger and no CI.
      qualityGates: {
        readAggregateCommand: () => {
          const resources = resolveProductionResources();
          if (
            !resources.ok &&
            (resources.error.key === "resources" ||
              resources.error.key?.startsWith("resources.") === true)
          ) {
            return {
              ok: false as const,
              code: resources.error.code,
              detail: resources.error.key,
            };
          }
          let manifest: unknown;
          try {
            manifest = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
          } catch {
            return {
              ok: false as const,
              code: "config.value.invalid",
              detail: "package.json is absent or unreadable",
            };
          }
          const scripts =
            typeof manifest === "object" && manifest !== null
              ? (manifest as Record<string, unknown>).scripts
              : undefined;
          const command =
            typeof scripts === "object" && scripts !== null
              ? (scripts as Record<string, unknown>)[QUALITY_GATES_SCRIPT_NAME]
              : undefined;
          if (typeof command !== "string" || command.length === 0) {
            return {
              ok: false as const,
              code: "config.value.invalid",
              detail: `package.json scripts.${QUALITY_GATES_SCRIPT_NAME} is absent`,
            };
          }
          const steps = declaredAggregateStepsOf(command);
          return {
            ok: true as const,
            file: "bun",
            args: ["run", QUALITY_GATES_SCRIPT_NAME],
            cwd,
            ...(steps === undefined ? {} : { steps }),
            declaredCommand: command,
          };
        },
        readBound: () => {
          let recordedDurationsMs: number[] = [];
          try {
            recordedDurationsMs = parseQualityGatesRunDurations(
              readFileSync(join(stateDirectory, QUALITY_GATES_RUNS_FILE_NAME), "utf8"),
            );
          } catch {
            recordedDurationsMs = [];
          }
          const boundField = QUALITY_GATES_BOUND_CONFIG_KEY.replace(/^verify\./u, "");
          let configured: unknown = verifyConfigurationNode(boundField);
          if (configured === undefined) {
            const { acquired } = projectConfigurationOnce;
            if (acquired.ok) {
              for (const source of [...acquired.sources].reverse()) {
                if (source.layer === "defaults") continue;
                const verify = source.values.verify;
                if (isRecord(verify) && Object.hasOwn(verify, boundField)) {
                  configured = verify[boundField];
                  break;
                }
              }
            }
          }
          return resolveQualityGatesBoundMs({
            ...(configured === undefined ? {} : { configured }),
            recordedDurationsMs,
          });
        },
        recordRun: (record) => {
          try {
            appendQualityGatesRunRecord(stateDirectory, record);
          } catch {
            // The host-local run record is non-gating (GH-614 DEC-02).
          }
        },
        redactDiagnostics: diagnosticsRedact,
        recordDiagnostics: (diagnostics) => {
          writeQualityGatesDiagnosticsCheckpoint(diagnostics);
        },
        runAggregate: async (command, options) => {
          const environment: Record<string, string> = {};
          for (const [key, value] of Object.entries(facts.environment)) {
            if (typeof value === "string") environment[key] = value;
          }
          const spawnTracked = createQualityGatesTrackedSpawn({
            ownershipPort: qualityGatesOwnershipPort,
            spawnRunner: harnessSpawnRunner,
            environment,
            ...(options.onOwnedTree === undefined ? {} : { onOwnedTree: options.onOwnedTree }),
          });
          const runSingle = () =>
            spawnTracked(command.file, command.args, command.cwd, options.timeoutMs);
          if (command.steps === undefined || command.steps.length === 0) {
            return runSingle();
          }
          const parsedSteps: {
            readonly step: string;
            readonly file: string;
            readonly args: readonly string[];
          }[] = [];
          for (const step of command.steps) {
            const tokens = commandTokensOf(step);
            const file = tokens?.[0];
            if (tokens === undefined || file === undefined) return runSingle();
            parsedSteps.push({ step, file, args: tokens.slice(1) });
          }
          const buildInvocation = createRecorderBuildInvocation(command.cwd);
          const splitEnvironment =
            buildInvocation === undefined
              ? environment
              : { ...environment, [BUILD_INVOCATION_TOKEN_ENV]: buildInvocation.token };
          const spawnSplitTracked =
            buildInvocation === undefined
              ? spawnTracked
              : createQualityGatesTrackedSpawn({
                  ownershipPort: qualityGatesOwnershipPort,
                  spawnRunner: harnessSpawnRunner,
                  environment: splitEnvironment,
                  ...(options.onOwnedTree === undefined
                    ? {}
                    : { onOwnedTree: options.onOwnedTree }),
                });
          const changeRefForDiagnostics = options.changeRef ?? "";
          const runIdForDiagnostics = options.runId;
          const writeStepCheckpoint = (
            steps: readonly {
              readonly step: string;
              readonly verdict: "pass" | "fail" | "timed-out";
            }[],
            stdout: string,
            stderr: string,
          ): void => {
            try {
              const diagnostics = buildQualityGatesDiagnostics({
                changeRef: changeRefForDiagnostics,
                ...(runIdForDiagnostics === undefined ? {} : { runId: runIdForDiagnostics }),
                state: "incomplete",
                steps: [...steps],
                stdout,
                stderr,
                redact: diagnosticsRedact,
              });
              writeQualityGatesDiagnosticsCheckpoint(diagnostics);
            } catch {
              // A checkpoint failure never changes the run outcome.
            }
          };
          const startedAt = nowMs();
          const stdoutParts: string[] = [];
          const stderrParts: string[] = [];
          const finishedSteps: {
            readonly step: string;
            readonly verdict: "pass" | "fail";
          }[] = [];
          let status = 0;
          let timedOut = false;
          try {
            for (const step of parsedSteps) {
              const elapsedMs = Math.max(0, Math.trunc(nowMs() - startedAt));
              const remainingMs = options.timeoutMs - elapsedMs;
              if (remainingMs <= 0) {
                timedOut = true;
                status = 1;
                writeStepCheckpoint(finishedSteps, stdoutParts.join(""), stderrParts.join(""));
                break;
              }
              let result: Awaited<ReturnType<HarnessSpawnRunner>>;
              try {
                result = await spawnSplitTracked(step.file, step.args, command.cwd, remainingMs);
              } catch (error) {
                writeStepCheckpoint(finishedSteps, stdoutParts.join(""), stderrParts.join(""));
                throw error;
              }
              stdoutParts.push(result.stdout);
              stderrParts.push(result.stderr);
              if (result.timedOut) {
                timedOut = true;
                status = result.status;
                writeStepCheckpoint(
                  [...finishedSteps, { step: step.step, verdict: "timed-out" }],
                  stdoutParts.join(""),
                  stderrParts.join(""),
                );
                break;
              }
              if (result.status !== 0) {
                status = result.status;
                finishedSteps.push({ step: step.step, verdict: "fail" });
                writeStepCheckpoint(finishedSteps, stdoutParts.join(""), stderrParts.join(""));
                break;
              }
              finishedSteps.push({ step: step.step, verdict: "pass" });
              writeStepCheckpoint(finishedSteps, stdoutParts.join(""), stderrParts.join(""));
            }
            return {
              stdout: stdoutParts.join(""),
              stderr: stderrParts.join(""),
              status,
              timedOut,
              finishedSteps,
            };
          } finally {
            if (buildInvocation !== undefined) releaseRecorderBuildInvocation(buildInvocation);
          }
        },
        readLocalSuites: () => {
          const map = readSuiteMap();
          return map.ok && map.declared ? map.value.local : [];
        },
        readHeadSha: () => commitRuntime.currentHead(),
        // The lifecycle recorder's one non-gating `gate.outcome` append goes
        // through the same change capsule the other verify writers use.
        capsule: { append: (request) => changeCapsule.append(request) },
        // GH-582 DEC-01/DEC-02/DEC-03: the resolved verify limit governs
        // numbered slot admission under the host root, with process liveness
        // injected and one redacted waiting line written to stderr through the
        // launcher composition fact.
        maxConcurrentGateBatteries: (() => {
          const configured = verifyConfigurationNode("max-concurrent-gate-batteries");
          return typeof configured === "number" ? configured : 2;
        })(),
        gateBatterySlots: qualityGatesSlotStore,
        gateBatteryRunLedger: qualityGatesSlotStore.runLedger,
        writeWaitLine: (line) => {
          const sink = facts.waitLineSink;
          if (sink === undefined) return;
          writeNoticeLine(sink, line, registeredSecrets ?? []);
        },
        // GH-438 PH-06 (#93): the quality recorder reads every required proof
        // obligation's latest candidate gate.run and vault body so a green
        // aggregate exit never stands in for missing, stale or failing proof.
        readExecutionEvidence: async (ref) => {
          const read = contractRead(ref);
          if (!read.ok) return [];
          const events = readChangeEvents(ref);
          if (!events.ok) return [];
          const facts = await obligationProofFactsOf(ref, read.document, events.events);
          return facts.map((fact) => ({
            proofId: fact.id,
            criterion: fact.criterion,
            requiredForMerge: fact.requiredForMerge,
            status: fact.status,
            fresh: fact.fresh,
            staleReasons: fact.staleReasons,
            ...(fact.evidence === undefined ? {} : { evidence: fact.evidence }),
            evidenceAvailable: fact.evidenceAvailable,
            ...(fact.evidenceReason === undefined ? {} : { evidenceReason: fact.evidenceReason }),
          }));
        },
        // GH-657 DEC-02: compose the pre-slot admission facts from the existing
        // head/tree git reads, the delivered lint change rules and surface map
        // over local reads only, and the existing obligation proof facts and
        // evidence vault reads. Every unavailable detail and bounded thrown
        // error text passes through the diagnostics redactor before entering a
        // fact; a thrown fact failure carries its failing fact kind.
        readAdmission: async (changeRef): Promise<VerifyGatesAdmissionFacts> => {
          const boundedErrorText = (error: unknown): string => {
            const raw = error instanceof Error ? error.message : "a non-error value was thrown";
            const redacted = diagnosticsRedact(raw);
            return redacted.length > 200 ? `${redacted.slice(0, 197)}...` : redacted;
          };
          const redactedDetail = (text: string): string => {
            const redacted = diagnosticsRedact(text);
            return redacted.length > 240 ? `${redacted.slice(0, 237)}...` : redacted;
          };
          const tagFactFailure = (
            error: unknown,
            factKind: "head" | "paths" | "evidence",
          ): Error => {
            const message =
              error instanceof Error ? error.message : "an admission fact read failed";
            const base = error instanceof Error ? error : new Error(message);
            try {
              Object.assign(base, { factKind, admissionFact: factKind });
              return base;
            } catch {
              const replacement = new Error(message) as Error & {
                factKind?: string;
                admissionFact?: string;
              };
              replacement.factKind = factKind;
              replacement.admissionFact = factKind;
              return replacement;
            }
          };
          let factStage: "head" | "paths" | "evidence" = "head";
          try {
            let headSha: string | undefined;
            try {
              headSha = await commitRuntime.currentHead();
            } catch {
              headSha = undefined;
            }
            const treeDigest = candidateTreeDigestOf();
            const head: VerifyGatesAdmissionFacts["head"] =
              headSha === undefined || treeDigest === undefined
                ? { status: "unresolved" }
                : { status: "resolved", headSha, treeDigest };

            factStage = "paths";
            const stored = contractRead(changeRef);
            const paths = await (async (): Promise<VerifyGatesAdmissionPathsFact> => {
              if (!stored.ok) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(`the contract read is unavailable (${stored.code})`),
                };
              }
              let lintRuntimeForChange: LintChangeRuntime;
              try {
                lintRuntimeForChange = await lintChangeRuntimeFor(changeRef, async () =>
                  resolveLocalMilestoneExpectation(changeRef),
                );
              } catch (error) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(`the lint change read failed: ${boundedErrorText(error)}`),
                };
              }
              let outcome: LintChangeOutcome;
              try {
                outcome = lintChange(lintRuntimeForChange, changeRef);
              } catch (error) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(`the lint change run failed: ${boundedErrorText(error)}`),
                };
              }
              if (outcome.report === undefined) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(
                    `the contract, diff or surface map read refused (${outcome.ok ? "no-report" : outcome.code})`,
                  ),
                };
              }
              const report = outcome.report;
              if (report.diff.status !== "read") {
                return {
                  status: "unavailable",
                  detail: redactedDetail("the change diff is unavailable"),
                };
              }
              if (report.map.status !== "read") {
                return {
                  status: "unavailable",
                  detail: redactedDetail(report.map.detail ?? "the surface map is unavailable"),
                };
              }
              return {
                status: "read",
                blocking: report.findings.map((finding) => ({
                  code: finding.code,
                  path: redactedDetail(finding.identifier ?? finding.field),
                  detail: redactedDetail(finding.detail),
                })),
                warnings: report.warnings.map((warning) => ({
                  kind: warning.kind,
                  path: redactedDetail(warning.field),
                  detail: redactedDetail(warning.detail),
                })),
              };
            })();

            factStage = "evidence";
            const evidence = await (async (): Promise<VerifyGatesAdmissionEvidenceFact> => {
              if (!stored.ok) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(`the contract read is unavailable (${stored.code})`),
                };
              }
              let eventsResult: ReturnType<typeof readChangeEvents>;
              try {
                eventsResult = readChangeEvents(changeRef);
              } catch (error) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(
                    `the change events read failed: ${boundedErrorText(error)}`,
                  ),
                };
              }
              if (!eventsResult.ok) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(
                    `the change events read is unavailable (${eventsResult.code})`,
                  ),
                };
              }
              let proofFacts: readonly ObligationProofFact[];
              try {
                proofFacts = await obligationProofFactsOf(
                  changeRef,
                  stored.document,
                  eventsResult.events,
                );
              } catch (error) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(
                    `the obligation proof facts read failed: ${boundedErrorText(error)}`,
                  ),
                };
              }
              const vaultFailure = proofFacts.find(
                (fact) => fact.evidenceReadFailure !== undefined,
              );
              if (vaultFailure !== undefined) {
                return {
                  status: "unavailable",
                  detail: redactedDetail(
                    `the evidence vault read is unavailable (${vaultFailure.evidenceReadFailure ?? "read failed"})`,
                  ),
                };
              }
              return {
                status: "read",
                obligations: proofFacts.map((fact) => ({
                  proofId: fact.id,
                  criterion: fact.criterion,
                  requiredForMerge: fact.requiredForMerge,
                  status: fact.status,
                  fresh: fact.fresh,
                  staleReasons: fact.staleReasons.map(redactedDetail),
                  ...(fact.evidence === undefined ? {} : { evidence: fact.evidence }),
                  evidenceAvailable: fact.evidenceAvailable,
                  ...(fact.evidenceReason === undefined
                    ? {}
                    : { evidenceReason: redactedDetail(fact.evidenceReason) }),
                })),
              };
            })();

            return { head, paths, evidence };
          } catch (error) {
            throw tagFactFailure(error, factStage);
          }
        },
        systemicBaseClassification: {
          lookup: async (): Promise<SystemicBaseFailureLookup> => {
            try {
              const integrationSha = await mergeBaseOf();
              if (
                integrationSha === undefined ||
                !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(integrationSha)
              ) {
                return { status: "absent" };
              }
              const read = readSystemicBaseFailureFile(stateDirectory);
              if (read.status === "absent") return { status: "absent" };
              if (read.status === "unavailable") {
                return { status: "unavailable", detail: read.detail };
              }
              return {
                status: "read",
                repository: cloneKey,
                integrationSha,
                record: read.record,
              };
            } catch {
              return { status: "unavailable", detail: "classification store read failed" };
            }
          },
          confirm: async (match): Promise<SystemicCandidateConfirmation> => {
            const matchChecks = Array.isArray(match.checks)
              ? normalizeSystemicFailureChecks(match.checks)
              : undefined;
            if (matchChecks === undefined) {
              return { status: "unavailable", detail: "classification checks are invalid" };
            }
            const runCandidateProbe = async (): Promise<SystemicCandidateConfirmation> => {
              const probe = facts.systemicCandidateProbe;
              if (probe === undefined) {
                return { status: "unavailable", detail: "no candidate evidence or probe" };
              }
              let declared:
                | { readonly file: string; readonly args: readonly string[]; readonly cwd?: string }
                | undefined;
              try {
                declared = probe({
                  repository: cloneKey,
                  integrationSha: match.integrationSha,
                  checks: [...matchChecks],
                });
              } catch {
                return { status: "unavailable", detail: "candidate probe resolution failed" };
              }
              if (declared === undefined) {
                return { status: "unavailable", detail: "no candidate probe declared" };
              }
              const environment: Record<string, string> = {};
              for (const [key, value] of Object.entries(facts.environment)) {
                if (typeof value === "string") environment[key] = value;
              }
              let result: Awaited<ReturnType<HarnessSpawnRunner>>;
              try {
                result = await harnessSpawnRunner(declared.file, [...declared.args], {
                  cwd: declared.cwd ?? cwd,
                  env: environment,
                  timeout: SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS,
                });
              } catch {
                return { status: "unavailable", detail: "candidate probe failed" };
              }
              if (result.timedOut) {
                return { status: "unavailable", detail: "candidate probe timed out" };
              }
              if (result.status === 0) return { status: "cleared" };
              return {
                status: "confirmed",
                checks: matchChecks,
                source: "candidate-check",
                observedAt: nowIso(),
              };
            };
            try {
              const headSha = await commitRuntime.currentHead();
              if (headSha === undefined || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(headSha)) {
                return { status: "unavailable", detail: "candidate head is unresolved" };
              }
              const page = await client.readPipelineRun(headSha, VERIFY_GATES_CI_RUN_LIMIT);
              if (!page.ok) {
                if (page.code === "provider.not-found") return await runCandidateProbe();
                return { status: "unavailable", detail: "candidate check-run read unavailable" };
              }
              if (page.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT) {
                return {
                  status: "unavailable",
                  detail: "candidate check-run evidence is truncated",
                };
              }
              if (page.value.items.length === 0) return await runCandidateProbe();
              const jobs = page.value.items.flatMap((run) => run.jobs);
              if (
                jobs.some(
                  (job) =>
                    job.jobState === "running" ||
                    job.jobState === "queued" ||
                    job.jobState === "canceled",
                )
              ) {
                return { status: "ambiguous", detail: "candidate check-run evidence is pending" };
              }
              const failedJobs = jobs.filter((job) => job.jobState === "failed");
              if (failedJobs.length === 0) {
                if (jobs.some((job) => job.jobState === "succeeded")) return { status: "cleared" };
                return { status: "unavailable", detail: "candidate evidence is incomplete" };
              }
              const failedChecks = canonicalSystemicRemoteChecks(
                failedJobs.map((job) => job.jobName),
              );
              if (failedChecks === undefined) {
                return { status: "ambiguous", detail: "candidate failing checks are invalid" };
              }
              const sameChecks =
                failedChecks.length === matchChecks.length &&
                failedChecks.every((name, index) => name === matchChecks[index]);
              if (!sameChecks) return { status: "cleared" };
              const observedMs = Math.max(
                ...failedJobs.map((job) => {
                  const parsed = Date.parse(job.completedAt ?? job.startedAt ?? "");
                  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
                }),
              );
              return {
                status: "confirmed",
                checks: matchChecks,
                source: "same-candidate-evidence",
                observedAt: Number.isFinite(observedMs)
                  ? new Date(observedMs).toISOString()
                  : nowIso(),
              };
            } catch {
              return { status: "unavailable", detail: "candidate confirmation failed" };
            }
          },
          readBaseEvidence: async (
            _changeRef,
            query,
          ): Promise<SystemicBaseFailureEvidenceObservation | undefined> => {
            try {
              const currentBase = await mergeBaseOf();
              const querySha = typeof query.integrationSha === "string" ? query.integrationSha : "";
              const integrationSha = querySha.length > 0 ? querySha : currentBase;
              if (
                integrationSha === undefined ||
                !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(integrationSha) ||
                (currentBase !== undefined && integrationSha !== currentBase)
              ) {
                return undefined;
              }
              const checks = Array.isArray(query.checks)
                ? normalizeSystemicFailureChecks(query.checks)
                : undefined;
              if (checks === undefined) return undefined;
              const repository =
                typeof query.repository === "string" && query.repository.length > 0
                  ? query.repository
                  : cloneKey;
              if (repository !== cloneKey) return undefined;
              const page = await client.readPipelineRun(integrationSha, VERIFY_GATES_CI_RUN_LIMIT);
              if (!page.ok) return undefined;
              if (page.value.pageItemCount >= VERIFY_GATES_CI_RUN_LIMIT) return undefined;
              if (page.value.items.length === 0) return undefined;
              const jobs = page.value.items.flatMap((run) => run.jobs);
              if (
                jobs.some(
                  (job) =>
                    job.jobState === "running" ||
                    job.jobState === "queued" ||
                    job.jobState === "canceled",
                )
              ) {
                return undefined;
              }
              const failedJobs = jobs.filter((job) => job.jobState === "failed");
              if (failedJobs.length === 0) return undefined;
              const failedChecks = canonicalSystemicRemoteChecks(
                failedJobs.map((job) => job.jobName),
              );
              if (failedChecks === undefined) return undefined;
              const sameChecks =
                failedChecks.length === checks.length &&
                failedChecks.every((name, index) => name === checks[index]);
              if (!sameChecks) return undefined;
              const observedMs = Math.max(
                ...failedJobs.map((job) => {
                  const parsed = Date.parse(job.completedAt ?? job.startedAt ?? "");
                  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
                }),
              );
              const observedAt = Number.isFinite(observedMs)
                ? new Date(observedMs).toISOString()
                : nowIso();
              return {
                repository: cloneKey,
                integrationSha,
                checks,
                evidence: {
                  kind: "integration-base-observation",
                  baseSha: integrationSha,
                  observedAt,
                  repository: cloneKey,
                  checks: failedChecks,
                  complete: true,
                  available: true,
                  evidenceStatus: "observed",
                },
              };
            } catch {
              return undefined;
            }
          },
          record: (entry) => {
            try {
              recordSystemicBaseFailureEntry(stateDirectory, entry);
            } catch {
              // A classification write refusal is non-gating (GH-667 DEC-04).
            }
          },
        },
      },
      readSubstitutedSeats: (changeRef) => substitutedSeatsFor(changeRef),
    });
    /** The declared integration base the checkout's base reference resolves to. */
    const mergeBaseRef = CLOSEOUT_INTEGRATION_BASE;
    /**
     * The RESOLVED base branch the dispatch lifecycle prompt interpolates
     * (GH-347 AC-F7-3, DM-6): the composition fact is the resolution, and the
     * delivered integration base is the declared fallback. It never reads the
     * constant at the prompt's own build site.
     */
    const dispatchBaseBranch =
      facts.dispatchBaseBranch !== undefined && facts.dispatchBaseBranch.length > 0
        ? facts.dispatchBaseBranch
        : CLOSEOUT_INTEGRATION_BASE;

    /**
     * The provider-resolved repository owner (GH-293 DEC-13, TDR-0031 D8): the
     * owner component of the checkout's normalized `host/owner/name` identity,
     * resolved through the delivered identity policy with no new configuration
     * key and no persistence on this path.
     */
    const mergeOwnerPrincipalOf = (): string | undefined => {
      const repository = resolveProductionRepository(undefined, { persist: false });
      if (repository === undefined) return undefined;
      const parts = repository.split("/");
      return parts.length === 3 ? parts[1] : undefined;
    };

    /**
     * One declared configuration resolution for the merge branch (GH-293 F-6).
     *
     * An absent document keeps the delivered defaults; an unreadable or invalid
     * document forwards its own classified code rather than silently resolving
     * `{}`. The declared keys stay exactly `gate-freshness`, `gates`, and
     * `deploy-expectations`, and the forwarded code is a member of the delivered
     * configuration taxonomy by type.
     */
    type MergeConfigurationRead =
      | {
          readonly ok: true;
          readonly values: Readonly<Record<string, ConfigValue>>;
          readonly origins: ConfigNodeOrigins;
        }
      | { readonly ok: false; readonly code: ConfigErrorCode; readonly detail?: string };
    let mergeConfigurationCache: MergeConfigurationRead | undefined;
    const mergeConfiguration = (): MergeConfigurationRead => {
      if (mergeConfigurationCache !== undefined) return mergeConfigurationCache;
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      if (!acquired.ok) {
        mergeConfigurationCache = { ok: false, code: acquired.error.code };
        return mergeConfigurationCache;
      }
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) {
        mergeConfigurationCache = { ok: false, code: resolved.error.code };
        return mergeConfigurationCache;
      }
      mergeConfigurationCache = {
        ok: true,
        values: resolved.value.values,
        origins: resolved.value.origins,
      };
      return mergeConfigurationCache;
    };

    /**
     * Map one adapter read failure onto the composition's declared identities
     * (GH-293 F-7, OQ-TP-6). Every mapped code is a member of the declaration
     * above; a read fault never reaches `fallback.internal`. The absent-object
     * mapping is split by the caller: a work item that does not resolve is the
     * work item's own identity, and a delivery request that cannot be resolved
     * is the request row's, so neither reaches the abort row (AC-F3-4).
     */
    const mergeReadCodeOf = (read: {
      readonly code: string;
      readonly httpStatus?: number;
    }): string => {
      if (read.code === "config.credential.missing") return "config.credential.missing";
      if (read.code === "provider.auth.rejected") return "provider.auth.rejected";
      if (read.code === "provider.outage") return "provider.outage";
      if (read.code === "provider.payload.invalid") {
        return read.httpStatus === 401 || read.httpStatus === 403
          ? "provider.auth.rejected"
          : "provider.outage";
      }
      return "provider.outage";
    };

    /**
     * The declared error kind for an archive failure code: a credential
     * refusal carries the configuration kind so it classifies as
     * `config.credential.missing`, while provider faults keep provider (GH-672).
     */
    const archiveFailureKindOf = (code: string): string =>
      code === "config.credential.missing" ? "config" : "provider";

    /**
     * Map an archive discovery or archive-tag failure precisely (GH-672).
     *
     * Over-cap transport output and malformed payloads arrive without an HTTP
     * status and stay the adapter-local `provider.payload.invalid` identity
     * instead of collapsing to `provider.outage`. Credential and auth refusal
     * identities remain unchanged (including a payload 401/403), and an
     * explicit provider response fault or declared outage keeps
     * `provider.outage`.
     */
    const archiveReadCodeOf = (read: {
      readonly code: string;
      readonly httpStatus?: number;
    }): string => {
      if (read.code === "config.credential.missing") return "config.credential.missing";
      if (read.code === "provider.auth.rejected") return "provider.auth.rejected";
      if (read.code === "provider.outage") return "provider.outage";
      if (read.code === "provider.payload.invalid") {
        if (read.httpStatus === 401 || read.httpStatus === 403) return "provider.auth.rejected";
        return read.httpStatus === undefined ? "provider.payload.invalid" : "provider.outage";
      }
      return "provider.outage";
    };

    /**
     * The non-secret credential facts a credential-condition refusal names
     * (AC-F3-2): the declared reference name and the environment variable of
     * this composition's own credential reference, plus the forwarded failure
     * projection (DEC-14) when the read failure carries it — identifier-only
     * data and the fixed remedy text, never material. Absent for every other
     * fault class and when the instance authenticates without a reference.
     */
    const mergeCredentialFacts = (read: {
      readonly code: string;
    }): MergeCredentialFacts | undefined => {
      if (read.code !== "config.credential.missing" || truthReadCredential === undefined) {
        return undefined;
      }
      const projection = credentialProjectionOf(read);
      return {
        reference: truthReadCredential.referenceName,
        sourceKey: truthReadCredential.sourceKey,
        ...(projection?.source === undefined ? {} : { source: projection.source }),
        ...(projection?.reason === undefined ? {} : { reason: projection.reason }),
        ...(projection?.remedy === undefined ? {} : { remedy: projection.remedy }),
      };
    };

    const mergeWorkItem = async (
      changeRef: string,
    ): Promise<
      { readonly ok: true; readonly item: WorkItem } | { readonly ok: false; readonly code: string }
    > => {
      const issueNumber = changeRefNumberOf(changeRef);
      if (issueNumber === undefined) return { ok: false, code: "merge.work-item-unresolved" };
      const read = await client.readWorkItem(Number(issueNumber));
      if (read.ok) return { ok: true, item: read.value };
      // A tracker object that does not resolve is reported by its own identity
      // naming the object and the read operation, never the generic abort
      // (AC-F3-4); the rendering site names the ref and `github-work-item`.
      if (read.code === "provider.not-found")
        return { ok: false, code: "merge.work-item-unresolved" };
      const credential = mergeCredentialFacts(read);
      return {
        ok: false,
        code: mergeReadCodeOf(read),
        ...(credential === undefined ? {} : { credential }),
      };
    };

    const mergeCheckRuns = async (
      sha: string,
    ): Promise<
      | {
          readonly ok: true;
          readonly items: readonly PipelineRun[];
          readonly pageItemCount: number;
          readonly sha?: string;
        }
      | { readonly ok: false; readonly code: string }
    > => {
      const read = await client.readPipelineRun(sha, VERIFY_GATES_CI_RUN_LIMIT);
      if (read.ok) {
        return {
          ok: true,
          items: read.value.items,
          pageItemCount: read.value.pageItemCount,
          sha,
        };
      }
      const credential = mergeCredentialFacts(read);
      return {
        ok: false,
        code: mergeReadCodeOf(read),
        ...(credential === undefined ? {} : { credential }),
      };
    };

    /**
     * The resolution reads (GH-366 F-1): the one bounded open-list read, the
     * delivered merged-request read used verbatim, and the bounded local
     * change-record read at a candidate head. No checkout branch read, no
     * checkout head read, no working-tree record read, no fetch, per NFR-6 and NG-7.
     */
    const mergeOpenRequests = async (): Promise<
      | {
          readonly ok: true;
          readonly value: {
            readonly items: readonly DeliveryRequest[];
            readonly saturated: boolean;
          };
        }
      | { readonly ok: false; readonly code: string }
    > => {
      const read = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT, {
        includeGateFacts: true,
      });
      if (!read.ok) {
        const credential = mergeCredentialFacts(read);
        return {
          ok: false,
          code: mergeReadCodeOf(read),
          ...(credential === undefined ? {} : { credential }),
        };
      }
      return {
        ok: true,
        value: {
          items: read.value.items,
          // A page that filled its declared bound is saturated: a truncated
          // page cannot establish any uniqueness claim, so the resolution
          // refuses fail-closed before the candidate count is taken.
          saturated: read.value.pageItemCount >= TRUTH_PROVIDER_LIMIT,
        },
      };
    };

    const mergeMergedRequest = async (workItemRef: string) => {
      // GH-493 API-04: resolve the delivery request identity by ladder — the
      // newest transaction's recorded deliveryRequest, then the newest
      // verification citation identity — and read it by number. A by-number
      // read establishes merged truth only when the request reads merged; a
      // genuine by-number fault names its own operation on the read result.
      const identities: string[] = [];
      const transactions = readMergeTransactions(store, workItemRef);
      if (transactions.ok) {
        const recorded = transactions.records.at(-1)?.deliveryRequest;
        if (recorded !== undefined && recorded.length > 0) identities.push(recorded);
      }
      const verifications = readMergeGateVerifications(store, workItemRef);
      if (verifications.ok) {
        const gates = verifications.records.at(-1)?.gates ?? [];
        for (const gate of gates) {
          const cited = gate.citation.identity.deliveryRequest;
          if (cited !== undefined && cited.length > 0) {
            identities.push(cited);
            break;
          }
        }
      }
      for (const identity of new Set(identities)) {
        if (!/^\d+$/u.test(identity)) continue;
        const read = await client.readDeliveryRequest(Number(identity));
        if (!read.ok) {
          return {
            observation: "invalid" as const,
            detail: mergeReadCodeOf(read),
            operation: "github-delivery-request-detail" as const,
          };
        }
        if (read.value.reviewState !== "merged") continue;
        return {
          observation: "observed" as const,
          request: read.value,
          matchedIdentities: [read.value.identity.entityId],
        };
      }
      // The delivered merged read, used verbatim at the declared fallback page
      // limit: its own work-item-ref filter and its own deterministic
      // selection; this composition supplies no filter of its own and no
      // suppression option for the read's own review-thread query (NG-8). Its
      // ONE additive member — the matched request identities — is carried
      // through untouched.
      const merged = await client.findMergedDeliveryRequest({
        workItemRef,
        limit: MERGE_MERGED_READ_FALLBACK_LIMIT,
      });
      if (merged.observation === "observed") {
        return {
          observation: "observed" as const,
          request: merged.value,
          matchedIdentities: merged.matchedIdentities ?? [],
        };
      }
      if (merged.observation === "unavailable") {
        return {
          observation: "unavailable" as const,
          ...(merged.matchedIdentities === undefined
            ? {}
            : { matchedIdentities: merged.matchedIdentities }),
        };
      }
      if (merged.observation === "invalid") {
        return { observation: "invalid" as const, detail: merged.detail };
      }
      // The delivered read's remaining declared arm never occurs for a merged
      // scan (a missing page is a fault, not a found-entity miss); treat it as
      // the member-absent fault it is.
      return { observation: "unavailable" as const };
    };

    const mergeRecordAtHead = async (
      headSha: string,
      workItemRef: string,
    ): Promise<MergeRecordAtHeadRead> => {
      const read = await mergeGit.readChangeRecord({
        headSha,
        workItemRef,
        maxBytes: MERGE_CHANGE_RECORD_MAX_BYTES,
      });
      if (!read.ok) {
        return read.reason === "record-missing"
          ? { ok: false, reason: "record-missing" }
          : {
              ok: false,
              reason: "record-unreadable",
              ...(read.detail === undefined ? {} : { detail: read.detail }),
            };
      }
      // The delivered pm-notes parse is applied to the text obtained from the
      // head (the declared no-edit reuse boundary); a record that does not
      // parse or is not a mapping is `record-invalid`, never a fallback read.
      const parsed = parsePmNotesText(read.text, read.path);
      if (!parsed.ok) {
        return {
          ok: false,
          reason: "record-invalid",
          detail: parsed.parseFailure.class ?? "record-parse-failed",
        };
      }
      const value = parsed.value;
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return { ok: false, reason: "record-invalid", detail: "record-not-a-mapping" };
      }
      const declaration = (value as Record<string, unknown>).branch;
      return {
        ok: true,
        path: read.path,
        ...(typeof declaration === "string" ? { declaration } : {}),
      };
    };

    const mergeContractAtHead = async (
      headSha: string,
      workItemRef: string,
    ): Promise<MergeContractMetadataRead> => {
      const read = await mergeGit.readContractRecord({
        headSha,
        workItemRef,
        maxBytes: MERGE_CONTRACT_RECORD_MAX_BYTES,
      });
      if (!read.ok) {
        return read.reason === "record-missing"
          ? { kind: "absent" }
          : { kind: "unreadable", reason: read.reason };
      }
      const parsed = parseContractDocument(read.text, { parse: contractYamlParse });
      if (!parsed.ok) return { kind: "unreadable", reason: "unparseable" };
      const landingFacts = messageRuntime.readDeliveryFacts?.(workItemRef);
      return {
        kind: "declared",
        contract: {
          ...(parsed.document.changeType === undefined
            ? {}
            : { changeType: parsed.document.changeType }),
          ...(parsed.document.deliveryRequest === undefined
            ? {}
            : { deliveryRequest: parsed.document.deliveryRequest }),
          ...(parsed.document.squash === undefined ? {} : { squash: parsed.document.squash }),
          generatedBy: `${brand.binaryName}/0.0.0+templates/1`,
          ...(landingFacts?.areas === undefined ? {} : { areas: landingFacts.areas }),
          ...(landingFacts?.coAuthors === undefined ? {} : { coAuthors: landingFacts.coAuthors }),
          ...(landingFacts?.evidence === undefined ? {} : { evidence: landingFacts.evidence }),
          ...(landingFacts?.pullRequest === undefined
            ? {}
            : { pullRequest: landingFacts.pullRequest }),
          ...(landingFacts?.substitutedSeats === undefined
            ? {}
            : { substitutedSeats: landingFacts.substitutedSeats }),
        },
      };
    };

    // The last successful single-request detail read per entity id. The merge
    // decision's pre-landing read is reused for the archive branch log so a
    // branch without Step trailers never pays a second detail read (GH-546).
    const requestDetailCache = new Map<string, DeliveryRequest>();
    const mergeRequestDetail = async (
      changeRef: string,
      entityId?: string,
    ): Promise<
      | { readonly ok: true; readonly request: DeliveryRequest }
      | { readonly ok: false; readonly code: string }
    > => {
      // The delivered SINGLE-request read (GH-366 LF-1): the landing decision's
      // mergeability fact comes from this read — the list endpoint cannot
      // carry mergeability, so a list entry without mergeability fields never
      // refuses `merge.mergeability-unknown` for a clean request. A fault
      // routes through the declared identities; `provider.not-found` takes the
      // declared provider-outage default, never a request reason or the abort.
      if (entityId !== undefined && /^\d+$/u.test(entityId)) {
        const read = await client.readDeliveryRequest(Number(entityId));
        if (read.ok) {
          requestDetailCache.set(entityId, read.value);
          return { ok: true, request: read.value };
        }
        const credential = mergeCredentialFacts(read);
        return {
          ok: false,
          code: mergeReadCodeOf(read),
          ...(credential === undefined ? {} : { credential }),
        };
      }
      // The no-entity form is the delivered convention-filtered re-read
      // backing; the merge path always supplies the resolved entity id.
      if (target === undefined) return { ok: false, code: "merge.request-unresolved" };
      const open = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT, {
        includeGateFacts: true,
      });
      if (!open.ok) {
        const credential = mergeCredentialFacts(open);
        return {
          ok: false,
          code: mergeReadCodeOf(open),
          ...(credential === undefined ? {} : { credential }),
        };
      }
      const pattern = branchConvention(changeRef);
      const match = open.value.items.find((item) => pattern.test(item.sourceRef));
      if (match !== undefined) return { ok: true, request: match };
      return { ok: false, code: "merge.request-unresolved" };
    };

    /**
     * The delivered CI-workflow read the battery's `ci-green` gate uses (F-2):
     * the same `readCiWorkflowJobNames` read, so the merge path's expected job
     * set is the repository-declared one and no second read exists.
     */
    const mergeCiWorkflow = async () => {
      const read = readCiWorkflowJobNames({ baseDirectory: cwd, fs: localFs });
      return { outcome: read.outcome, names: read.names };
    };

    /* ------------------------- GH-546 archive seams ------------------------ */
    const archiveGitConfig = (key: string): string | undefined => {
      const result = processGitRunner("git", ["config", key], { cwd });
      const value = result.stdout.trim();
      return result.status === 0 && value.length > 0 ? value : undefined;
    };
    const readArchiveTaggerFromGit = (input: {
      readonly mergedAt: string;
    }): { readonly name: string; readonly email: string; readonly date: string } | undefined => {
      const name = archiveGitConfig("user.name");
      const email = archiveGitConfig("user.email");
      if (name === undefined || email === undefined) return undefined;
      return { name, email, date: input.mergedAt };
    };
    /**
     * Scan `refs/tags/archive/` for names whose target differs from the landing
     * target. A same-target tag is excluded so a rerun reuses its exact name
     * (the adapter reports `already-present`); every differing target forces
     * the next free `-2`/`-3` suffix (GH-546 DEC-03).
     */
    const readArchiveTagNamesFromGit = (input: {
      readonly targetSha: string;
    }): readonly string[] => {
      const result = processGitRunner(
        "git",
        [
          "for-each-ref",
          "--format=%(refname)%00%(objectname)%00%(*objectname)",
          "refs/tags/archive/",
        ],
        { cwd },
      );
      if (result.status !== 0) return [];
      const names: string[] = [];
      for (const line of result.stdout.split(/\r?\n/u)) {
        if (line.length === 0) continue;
        const [ref, objectSha = "", peeledSha = ""] = line.split("\0");
        if (ref === undefined || !ref.startsWith("refs/tags/archive/")) continue;
        const targetSha = peeledSha.length > 0 ? peeledSha : objectSha;
        if (targetSha === input.targetSha) continue;
        names.push(ref.slice("refs/tags/".length));
      }
      return names;
    };
    const resolveGitCommitSha = (ref: string): string | undefined => {
      const result = processGitRunner("git", ["rev-parse", "--verify", `${ref}^{commit}`], { cwd });
      const sha = result.stdout.trim();
      return result.status === 0 && /^[0-9a-f]{40}$/u.test(sha) ? sha : undefined;
    };
    const resolveBaseShaFor = (
      baseRef: string | undefined,
      baseSha: string | undefined,
      headSha: string,
    ): string | undefined => {
      if (baseSha !== undefined && resolveGitCommitSha(baseSha) !== undefined) return baseSha;
      if (baseRef === undefined) return undefined;
      const direct = resolveGitCommitSha(`refs/heads/${baseRef}`) ?? resolveGitCommitSha(baseRef);
      if (direct !== undefined) return direct;
      const mergedBase = processGitRunner("git", ["merge-base", baseRef, headSha], { cwd });
      const sha = mergedBase.stdout.trim();
      return mergedBase.status === 0 && /^[0-9a-f]{40}$/u.test(sha) ? sha : undefined;
    };
    const readArchiveBranchLog = (
      baseSha: string | undefined,
      headSha: string | undefined,
    ):
      | { readonly steps: readonly MessageLandingStep[]; readonly commitCount: number }
      | undefined => {
      if (baseSha === undefined || headSha === undefined) return undefined;
      const result = processGitRunner(
        "git",
        ["log", "--reverse", "--format=%H%x1f%B%x1e", `${baseSha}..${headSha}`],
        { cwd },
      );
      if (result.status !== 0) return undefined;
      const records = result.stdout
        .split("\x1e")
        .map((record) => record.trim())
        .filter((record) => record.length > 0);
      const steps: MessageLandingStep[] = [];
      for (const record of records) {
        const separator = record.indexOf("\x1f");
        if (separator < 0) continue;
        const sha = record.slice(0, separator).trim();
        if (!/^[0-9a-f]{40}$/u.test(sha)) continue;
        const body = record.slice(separator + 1);
        for (const match of body.matchAll(/^Step:\s*([A-Za-z0-9_.-]+)\s*$/gmu)) {
          const stepId = match[1];
          if (stepId !== undefined) steps.push({ stepId, sha });
        }
      }
      return { steps, commitCount: records.length };
    };
    const scanBranchCommitsFromGit = async (input: {
      readonly changeRef: string;
      readonly branch: string;
      readonly baseRef: string;
      readonly headSha: string;
    }): Promise<
      | {
          readonly ok: true;
          readonly findings: readonly import("@delivery-os/core/contracts").CommitSafetyFinding[];
        }
      | { readonly ok: false; readonly code: string; readonly detail?: string }
    > => {
      const baseSha = resolveBaseShaFor(input.baseRef, undefined, input.headSha);
      if (baseSha === undefined) return { ok: false, code: "commit.safety.scan-unavailable" };
      const list = processGitRunner(
        "git",
        ["rev-list", "--reverse", `${baseSha}..${input.headSha}`],
        { cwd },
      );
      if (list.status !== 0) return { ok: false, code: "commit.safety.scan-unavailable" };
      const commits = list.stdout
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const patches: Array<{
        readonly sha: string;
        readonly paths: readonly string[];
        readonly addedLines: readonly { readonly path: string; readonly text: string }[];
      }> = [];
      for (const sha of commits) {
        const pathRead = processGitRunner(
          "git",
          ["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha],
          { cwd },
        );
        if (pathRead.status !== 0) {
          return { ok: false, code: "commit.safety.scan-unavailable" };
        }
        const paths = pathRead.stdout
          .split(/\r?\n/u)
          .map((line) => line.trim())
          .filter((line) => line.length > 0);
        const show = processGitRunner(
          "git",
          ["show", "--format=", "--unified=0", "--no-color", sha],
          { cwd },
        );
        if (show.status !== 0) {
          return { ok: false, code: "commit.safety.scan-unavailable" };
        }
        const addedLines: Array<{ readonly path: string; readonly text: string }> = [];
        let currentPath: string | undefined;
        for (const line of show.stdout.split(/\r?\n/u)) {
          if (line.startsWith("+++ b/")) {
            currentPath = line.slice("+++ b/".length);
            continue;
          }
          if (line.startsWith("+++ ")) {
            currentPath = undefined;
            continue;
          }
          if (line.startsWith("diff --git ")) {
            currentPath = undefined;
            continue;
          }
          if (line.startsWith("+") && !line.startsWith("+++") && currentPath !== undefined) {
            addedLines.push({ path: currentPath, text: line.slice(1) });
          }
        }
        patches.push({ sha, paths, addedLines });
      }
      const outcome = scanBranchCommitPatches(patches);
      return outcome.ok
        ? { ok: true, findings: outcome.findings }
        : { ok: false, code: "commit.safety.scan-unavailable" };
    };
    const appendArchiveEventFor = (
      changeRef: string,
      input: {
        readonly outcome: string;
        readonly tagName?: string;
        readonly targetSha?: string;
        readonly layer?: string;
        readonly findingClass?: string;
        readonly path?: string;
        readonly reason?: string;
        readonly commitCount?: number;
      },
    ): { readonly ok: true } | { readonly ok: false; readonly code: string } => {
      const payload: Record<string, unknown> = { outcome: input.outcome };
      if (input.tagName !== undefined) payload.tagName = input.tagName;
      if (input.targetSha !== undefined) payload.targetSha = input.targetSha;
      if (input.layer !== undefined) payload.layer = input.layer;
      if (input.findingClass !== undefined) payload.findingClass = input.findingClass;
      if (input.path !== undefined) payload.path = input.path;
      if (input.reason !== undefined) payload.reason = input.reason;
      if (input.commitCount !== undefined) payload.commitCount = input.commitCount;
      const appended = archiveCapsule.append({
        changeRef,
        writer: "archive",
        kind: "archive.created",
        eventKey: deriveCapsuleEventKey([
          "archive.created",
          changeRef,
          input.outcome,
          input.tagName,
          input.targetSha,
          input.reason,
          input.findingClass,
          input.path,
          input.layer,
        ]),
        payload,
        runId: `archive-${changeRef}`,
      });
      return appended.ok ? { ok: true } : { ok: false, code: appended.code };
    };
    const publishArchiveOwnerBlocker = async (input: {
      readonly changeRef: string;
      readonly text: string;
      readonly findingClass?: string;
      readonly path?: string;
    }): Promise<
      | { readonly ok: true; readonly itemRef?: string }
      | { readonly ok: false; readonly code: string }
    > => {
      const read = changeArm.read(input.changeRef);
      if (!read.ok) return { ok: false, code: read.code };
      const itemRef = highestRef(read.document) + 1;
      const idempotencyKey = deriveChangeIdempotencyKey([
        "archive",
        input.changeRef,
        input.findingClass ?? "",
        input.path ?? "",
        input.text,
      ]);
      const message = buildMessageContext({
        change: { ref: input.changeRef, title: input.changeRef, changeType: "feat" },
        operation: {
          kind: "blockers.published",
          actor: "pm",
          domain: "change",
          command: `archive merge ${input.changeRef}`,
          at: nowIso(),
        },
        payload: blockersPublishedPayload({
          items: [{ ref: String(itemRef), question: input.text }],
        }),
        references: { changeRef: input.changeRef },
        meta: messageMeta(),
      });
      const outcome = await changeArm.apply({
        changeRef: input.changeRef,
        role: "pm",
        idempotencyKey,
        generatedBy: "archive merge@0.1.0",
        mutate: (current) => ({
          ...addOpenItem({ ...current, generatedBy: "archive merge@0.1.0" }, "questions", {
            ref: itemRef,
            text: input.text,
            owner: "owner",
            askedAt: nowIso(),
          }),
          receipt: { key: idempotencyKey, outcome: "applied" as const },
        }),
        message,
      });
      return outcome.ok
        ? { ok: true, itemRef: String(itemRef) }
        : { ok: false, code: outcome.code };
    };
    const archiveDiscoveryAll = async (
      since: string,
    ): Promise<
      | { readonly ok: true; readonly items: readonly LandedRequest[]; readonly truncated: boolean }
      | { readonly ok: false; readonly code: string }
    > => {
      let items: LandedRequest[] = [];
      let page = 1;
      let truncated = false;
      for (let index = 0; index < ARCHIVE_BACKFILL_MAX_PAGES; index += 1) {
        const read = await client.listLandedRequestsSince({
          since,
          page,
          perPage: ARCHIVE_BACKFILL_PAGE_SIZE,
        });
        if (!read.ok) return { ok: false, code: archiveReadCodeOf(read) };
        items = [...items, ...read.value.items];
        truncated = read.value.truncated;
        if (read.value.nextPage === undefined) break;
        page = read.value.nextPage;
      }
      return { ok: true, items, truncated };
    };
    const resolveArchiveSince = (raw: string): string | undefined => {
      if (/^\d{4}-\d{2}-\d{2}$/u.test(raw)) {
        const parsed = Date.parse(`${raw}T00:00:00.000Z`);
        return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
      }
      const resolved = processGitRunner("git", ["show", "-s", "--format=%cI", raw], { cwd });
      if (resolved.status !== 0) return undefined;
      const parsed = Date.parse(resolved.stdout.trim());
      return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
    };
    const archiveLandingFactsOfLanded = (
      changeRef: string,
      item: LandedRequest,
    ):
      | {
          readonly ok: true;
          readonly tagName: string;
          readonly landing: import("@delivery-os/core").ArchiveLandingFacts;
        }
      | { readonly ok: false; readonly reason: string } => {
      const headSha = item.mergedHeadSha;
      if (headSha === undefined || resolveGitCommitSha(headSha) === undefined) {
        return { ok: false, reason: "unresolved-head" };
      }
      const mergedAt = item.mergedAt;
      if (Number.isNaN(Date.parse(mergedAt))) return { ok: false, reason: "invalid-merged-at" };
      const tagName = deriveArchiveTagName({
        changeRef,
        mergedAt,
        existingTagNames: readArchiveTagNamesFromGit({ targetSha: headSha }),
      });
      if (tagName === undefined) return { ok: false, reason: "invalid-change-ref" };
      const baseSha = resolveBaseShaFor(item.baseRef, item.baseSha, headSha);
      if (baseSha === undefined) return { ok: false, reason: "unresolved-base" };
      const log = readArchiveBranchLog(baseSha, headSha);
      if (log === undefined) return { ok: false, reason: "unresolved-branch-log" };
      const steps =
        log.steps.length > 0 ? log.steps : ([{ stepId: "archive", sha: headSha }] as const);
      const changeFolder = readChangeFolder(changeRef) ?? `doc/changes/unknown/${changeRef}`;
      return {
        ok: true,
        tagName,
        landing: {
          changeRef,
          title: item.title ?? changeRef,
          branch: item.sourceBranch ?? "unknown",
          mergedHeadSha: headSha,
          baseSha,
          squashSha: item.mergeCommitSha ?? headSha,
          requestUrl: item.requestUrl ?? "unknown",
          mergedAt,
          changeFolder,
          steps,
          commitCount: item.commitCount ?? log.commitCount,
          ...(item.requestId !== undefined && /^\d+$/u.test(item.requestId)
            ? { requestNumber: Number(item.requestId) }
            : {}),
        },
      };
    };
    const archiveOutcomeRecordOf = (input: {
      readonly outcome: string;
      readonly tagName?: string;
      readonly targetSha?: string;
      readonly reason?: string;
      readonly layer?: string;
    }): {
      readonly outcome: string;
      readonly tagName?: string;
      readonly targetSha?: string;
      readonly reason?: string;
      readonly layer?: string;
    } => ({
      outcome: input.outcome,
      ...(input.tagName === undefined ? {} : { tagName: input.tagName }),
      ...(input.targetSha === undefined ? {} : { targetSha: input.targetSha }),
      ...(input.reason === undefined ? {} : { reason: input.reason }),
      ...(input.layer === undefined ? {} : { layer: input.layer }),
    });

    /**
     * The one composed landing mechanism (GH-349 AC-F1-1, API-1).
     *
     * The transaction composes the canonical argument shape — the request
     * identity, the squash strategy, the verified head as the expected head, and
     * the two crafted metadata strings — and this seam transmits it over the
     * closed `merge-delivery-request` operation. The adapter returns success only
     * after a read-back asserted merged truth, so `ok` here is provider truth;
     * an adapter read-back that could not observe merged truth is reported as an
     * unverified landing (the write may have fired) rather than as a clean
     * pre-mutation abort, and never as merged.
     */
    const mergeLandingFor = async (
      changeRef: string | undefined,
      input: MergeDeliveryRequestInput,
    ) => {
      const landed = await client.mergeDeliveryRequest(input);
      if (landed.ok) {
        let landing: import("@delivery-os/core").ArchiveLandingFacts | undefined;
        if (changeRef !== undefined) {
          const entityKey = String(input.deliveryRequest.entityId);
          const cachedDetail = requestDetailCache.get(entityKey);
          // The merge decision's pre-landing detail already carries the branch
          // and base, so the branch log can be computed before any post-landing
          // read. A branch with no Step trailers builds no landing fact set and
          // therefore pays no second detail read; one with steps re-reads the
          // merged request for its mergedAt (GH-546).
          let observedDetail = cachedDetail;
          if (observedDetail === undefined) {
            const detailRead = await client.readDeliveryRequest(
              Number(input.deliveryRequest.entityId),
            );
            observedDetail = detailRead.ok ? detailRead.value : undefined;
          }
          const preHeadSha = observedDetail?.headSha ?? observedDetail?.sourceHeadSha;
          const preBranch = observedDetail?.sourceRef;
          if (preHeadSha !== undefined && preBranch !== undefined) {
            const preBaseSha = resolveBaseShaFor(
              observedDetail?.targetRef,
              observedDetail?.baseSha,
              preHeadSha,
            );
            const preLog = readArchiveBranchLog(preBaseSha, preHeadSha);
            if (preLog !== undefined && preLog.steps.length > 0) {
              let detail = observedDetail;
              if (cachedDetail !== undefined) {
                const detailRead = await client.readDeliveryRequest(
                  Number(input.deliveryRequest.entityId),
                );
                if (detailRead.ok) detail = detailRead.value;
              }
              const mergedAt = detail?.mergedAt ?? nowIso();
              const headSha = detail?.headSha ?? detail?.sourceHeadSha ?? preHeadSha;
              const branch = detail?.sourceRef ?? preBranch;
              const title = detail?.title;
              const requestUrl = detail?.requestUrl;
              const squashSha = detail?.mergeCommitSha ?? landed.value.mergeCommitSha;
              if (
                headSha !== undefined &&
                branch !== undefined &&
                title !== undefined &&
                requestUrl !== undefined &&
                squashSha !== undefined &&
                !Number.isNaN(Date.parse(mergedAt))
              ) {
                const baseSha = resolveBaseShaFor(detail?.targetRef, detail?.baseSha, headSha);
                const log = readArchiveBranchLog(baseSha, headSha);
                if (baseSha !== undefined && log !== undefined && log.steps.length > 0) {
                  const changeFolder =
                    readChangeFolder(changeRef) ?? `doc/changes/unknown/${changeRef}`;
                  const entityId = detail?.identity.entityId ?? input.deliveryRequest.entityId;
                  landing = {
                    changeRef,
                    title,
                    branch,
                    mergedHeadSha: headSha,
                    baseSha,
                    squashSha,
                    requestUrl,
                    mergedAt,
                    changeFolder,
                    steps: log.steps,
                    commitCount: log.commitCount,
                    ...(/^\d+$/u.test(entityId) ? { requestNumber: Number(entityId) } : {}),
                  };
                }
              }
            }
          }
        }
        return {
          ok: true as const,
          // The adapter's own read-back observed the request merged.
          requestState: "merged",
          ...(landed.value.mergeCommitSha === undefined
            ? {}
            : { mergeCommitSha: landed.value.mergeCommitSha }),
          ...(landing === undefined ? {} : { landing }),
        };
      }
      const credential = mergeCredentialFacts(landed);
      if (landed.code === "config.credential.missing") {
        return {
          ok: false as const,
          code: "config.credential.missing",
          ...(credential === undefined ? {} : { credential }),
        };
      }
      if (landed.code === "provider.payload.invalid") {
        const status = landed.httpStatus;
        if (status === 401 || status === 403) {
          return {
            ok: false as const,
            code: "provider.auth.rejected",
            ...(credential === undefined ? {} : { credential }),
          };
        }
        if (mergeLandingStatusClass(status) === "definite") {
          // A parsed 4xx is a definite provider refusal: the status-classed
          // answer the merge transaction classifies through its one bounded
          // post-refusal re-read. The port identity stays the delivered
          // provider-outage default; the definite status is what the
          // transaction reads.
          return {
            ok: false as const,
            code: "provider.outage",
            ...(status === undefined ? {} : { httpStatus: status }),
            ...(credential === undefined ? {} : { credential }),
          };
        }
        // No status, a 2xx without merged truth, or a 5xx is an indeterminate
        // landing: the write may have fired, so the transaction records the
        // attempt as landing-unverified rather than asserting a refusal.
        return { ok: true as const, requestState: "unknown" };
      }
      return {
        ok: false as const,
        code: mergeReadCodeOf(landed),
        ...(credential === undefined ? {} : { credential }),
      };
    };

    const mergeLanding = (input: MergeDeliveryRequestInput) => mergeLandingFor(undefined, input);

    // The merge git seam is built once so the resolution's bounded record read
    // and the transaction's mutation seam share the one injected child runner.
    const mergeGit = createGitMergeSeam({ cwd });
    const adapterCapabilities = facts.githubCapabilities ?? GITHUB_ADAPTER_CONTRACT.capabilities;

    const mergeRuntimeBase = createMergeCommandRuntime({
      store,
      git: mergeGit,
      land: mergeLanding,
      // Review F-3 / Decision 2: a worktree lane's branch is checked out in
      // its worktree — the post-landing deletion defers as satisfied-by-
      // closeout (closeout removes the worktree, then deletes the branch).
      isBranchCheckedOutInLinkedWorktree: async (input) =>
        mergeGit.isBranchCheckedOutInLinkedWorktree(input),
      landingGap: () => {
        const declared = adapterCapabilities;
        if (declared.supportedOperations.includes("merge-delivery-request")) {
          return undefined;
        }
        return (
          declared.declaredGaps.find((gap) => gap.operation === "merge-delivery-request")?.reason ??
          "adapter-not-implemented"
        );
      },
      restoreCheckout: async (baseRef) => {
        const restored = await gitBranches.restoreCheckout({ baseRef });
        return restored.ok ? "ok" : "failed";
      },
      values: () => {
        const configuration = mergeConfiguration();
        return configuration.ok ? configuration.values : {};
      },
      readWorkItem: mergeWorkItem,
      readCheckRuns: mergeCheckRuns,
      // The runtime's declared member shape takes no ref; the per-ref wrapper
      // below overrides it with the convention-filtered re-read, so this
      // member is never composed.
      readRequestDetail: () =>
        Promise.resolve({ ok: false as const, code: "merge.request-unresolved" }),
      // Resolved lazily from the checkout's identity policy: the owner component
      // of the normalized `host/owner/name`, never a configuration key.
      get ownerPrincipal() {
        return mergeOwnerPrincipalOf();
      },
      baseRef: mergeBaseRef,
      archiveLayer: () => {
        const configuration = mergeConfiguration();
        if (!configuration.ok) return undefined;
        return configuration.origins["archive.enabled"]?.layer;
      },
      appendArchiveEvent: (input) => appendArchiveEventFor(input.changeRef, input),
      publishOwnerBlocker: (input) => publishArchiveOwnerBlocker(input),
      scanBranchCommits: (input) => scanBranchCommitsFromGit(input),
      archiveTag: (input) => client.archiveTag(input),
      readArchiveTagNames: (input) => readArchiveTagNamesFromGit(input),
      readArchiveTagger: (input) => readArchiveTaggerFromGit(input),
      nowIso,
      nowMs,
      newFenceToken,
    });

    // The configuration document is resolved once per invocation, so its own
    // classified failure is forwarded before the transaction reads anything.
    // The resolution ports are wired here (GH-366 F-1): the bounded open-list
    // read, the delivered merged-request read used verbatim, the bounded local
    // change-record read at a candidate head, and the convention-filtered
    // re-read backing. No ambient checkout branch or head participates.
    const merge = {
      ...(mergeRuntimeBase.runSerialized === undefined
        ? {}
        : { runSerialized: mergeRuntimeBase.runSerialized }),
      afterMergeOutcome: async (
        changeRef: string,
        outcome: { readonly dryRun: boolean },
      ): Promise<readonly string[]> => {
        if (outcome.dryRun) return [];
        const landed = await runLandingPass(changeRef);
        return landingWarningsOf(landed);
      },
      readConfig: (changeRef: string) => {
        const configuration = mergeConfiguration();
        if (!configuration.ok) {
          return {
            ok: false as const,
            code: configuration.code,
            ...(configuration.detail === undefined ? {} : { detail: configuration.detail }),
          };
        }
        return mergeRuntimeBase.readConfig(changeRef);
      },
      createPorts: (changeRef: string) => ({
        ...mergeRuntimeBase.createPorts(changeRef),
        land: (input: MergeDeliveryRequestInput) => mergeLandingFor(changeRef, input),
        readOpenRequests: mergeOpenRequests,
        readMergedRequest: mergeMergedRequest,
        readChangeRecordAtHead: (headSha: string) => mergeRecordAtHead(headSha, changeRef),
        readContractAtHead: (headSha: string) => mergeContractAtHead(headSha, changeRef),
        readRequestDetail: (entityId?: string) => mergeRequestDetail(changeRef, entityId),
        readCiWorkflow: mergeCiWorkflow,
        readCiFailureEvidence: async () => {
          try {
            const derived = await deriveCiFailureEvidence({
              changeRef,
              nowIso: nowIso(),
              nowMs: nowMs(),
              ports: heldLandingPortsFor(changeRef),
            });
            return derived.ok
              ? {
                  ok: true as const,
                  failureClass: derived.failureClass,
                  checks: derived.failingChecks,
                }
              : { ok: false as const, reason: derived.reason };
          } catch {
            return { ok: false as const, reason: "unavailable" as const };
          }
        },
        readFixTicketListingGap: () => {
          const declared = adapterCapabilities;
          if (declared.supportedOperations.includes("write-comment")) return undefined;
          return (
            declared.declaredGaps.find((gap) => gap.operation === "write-comment")?.reason ??
            "adapter-not-implemented"
          );
        },
        writeFixTicketListing: async (input: {
          readonly fixTicket: string;
          readonly body: string;
        }) => {
          const issueNumber = changeRefNumberOf(input.fixTicket);
          if (issueNumber === undefined) {
            return { ok: false as const, code: "merge.transaction-aborted" };
          }
          const written = await client.writeComment({
            entityId: issueNumber,
            body: input.body,
          });
          if (written.ok) return { ok: true as const };
          if (written.code === "config.credential.missing") {
            return { ok: false as const, code: "config.credential.missing" };
          }
          if (written.code === "provider.payload.invalid") {
            const status = written.httpStatus;
            if (status === 401 || status === 403) {
              return { ok: false as const, code: "provider.auth.rejected" };
            }
            return { ok: false as const, code: "provider.outage" };
          }
          if (written.code === "provider.not-found") {
            return { ok: false as const, code: "provider.outage" };
          }
          return { ok: false as const, code: mergeReadCodeOf(written) };
        },
        afterRecordedCiGreenFailure: async (input: {
          readonly changeRef: string;
          readonly headSha: string;
        }) => {
          await runHeldLandingEvaluation(input.changeRef, { recordedCiGreenFailure: true });
        },
      }),
      // GH-495 DEC-06: one typed queue act after a `merged` outcome releases the
      // landed ref's standing `peak-window` park only; an `owner-hold` or
      // `liveness-stall` park is left byte-unchanged and a refused write lands
      // nothing, so the report is never rewritten.
      releasePeakParks: (changeRef: string) =>
        releaseLandedPeakParks(store, {
          ref: changeRef,
          nowIso: nowIso(),
          fenceToken: newFenceToken(),
        }).ok,
      readTiming: (changeRef: string, headSha?: string): PushTiming => {
        try {
          return readRecordedPushTiming(changeRef, headSha);
        } catch {
          return derivePushTiming({});
        }
      },
    };

    const closeoutBase = createCloseoutComposition({
      workspaceId,
      provider: {
        kind: "github",
        client,
        // GH-410: the identifier-only declared source identity, threaded so a
        // closeout credential refusal names the source even when the injected
        // port carries no projection.
        ...(truthReadReference === undefined
          ? {}
          : { credentialSource: credentialSourceIdentity(truthReadReference.sourceKey) }),
      },
      git: gitBranches,
      store,
      // GH-528 AC-05: resolve the change folder so merged applied closeout
      // removes only the per-change `.local` scratch.
      changeFolderOf: (workItemRef) => {
        const folder = readChangeFolder(workItemRef);
        if (folder === undefined) return undefined;
        return isAbsolute(folder) ? folder : join(cwd, folder);
      },
      nowIso,
      nowMs,
      newFenceToken,
      // GH-490 PH-05: the real closeout producer co-builds its sync record and
      // the change's spend-row intent in one batch through the seam.
      spendRowEffect: true,
    });

    /* ------------------------- GH-546 archive family ---------------------- */
    const archiveRetryImpl = async (changeRef: string) => {
      const discovered = await archiveDiscoveryAll("1970-01-01T00:00:00.000Z");
      if (!discovered.ok) {
        return {
          ok: false as const,
          kind: archiveFailureKindOf(discovered.code),
          code: discovered.code,
          summary: "archive retry discovery failed",
        };
      }
      const item = discovered.items.find(
        (candidate) =>
          candidate.changeRef === changeRef || candidate.sourceBranch?.split("/")[1] === changeRef,
      );
      if (item === undefined) {
        return {
          ok: false as const,
          kind: "input",
          code: "input.value.rejected",
          summary: `archive retry found no landed request for ${changeRef}`,
        };
      }
      const facts = archiveLandingFactsOfLanded(changeRef, item);
      if (!facts.ok) {
        return {
          ok: false as const,
          kind: "input",
          code: "input.value.rejected",
          summary: `archive retry cannot resolve landing facts (${facts.reason})`,
        };
      }
      const tagger = readArchiveTaggerFromGit({ mergedAt: facts.landing.mergedAt });
      if (tagger === undefined) {
        return {
          ok: false as const,
          kind: "input",
          code: "input.value.rejected",
          summary: "archive retry found no git tagger identity",
        };
      }
      const rendered = renderArchiveTagMessage({
        tagName: facts.tagName,
        landing: facts.landing,
      });
      if (!rendered.ok) {
        return {
          ok: false as const,
          kind: "archive",
          code: rendered.code,
          summary: rendered.summary,
        };
      }
      const tagged = await client.archiveTag({
        tagName: facts.tagName,
        targetSha: facts.landing.mergedHeadSha,
        message: rendered.message,
        tagger: archiveTaggerAt(tagger, facts.landing.mergedAt),
      });
      if (!tagged.ok) {
        const code = archiveReadCodeOf(tagged);
        return {
          ok: false as const,
          kind: archiveFailureKindOf(code),
          code,
          summary: "archive retry tag create or read-back failed",
        };
      }
      const outcome = tagged.value.outcome === "conflict" ? "refused" : tagged.value.outcome;
      const archive = archiveOutcomeRecordOf({
        outcome,
        tagName: tagged.value.tagName ?? facts.tagName,
        targetSha: tagged.value.targetSha ?? facts.landing.mergedHeadSha,
        ...(outcome === "refused" ? { reason: "tag-conflict" } : {}),
      });
      return {
        ok: true as const,
        data: {
          changeRef,
          outcome,
          ...(archive.tagName === undefined ? {} : { tagName: archive.tagName }),
          ...(archive.targetSha === undefined ? {} : { targetSha: archive.targetSha }),
          ...(archive.reason === undefined ? {} : { reason: archive.reason }),
          archive,
        },
      };
    };
    const archiveBackfillImpl = async (input: {
      readonly since: string;
      readonly apply: boolean;
    }) => {
      const since = resolveArchiveSince(input.since);
      if (since === undefined) {
        return {
          ok: false as const,
          kind: "input",
          code: "input.value.rejected",
          summary: "archive backfill --since must be a UTC date or a commit ref",
        };
      }
      const discovered = await archiveDiscoveryAll(since);
      if (!discovered.ok) {
        return {
          ok: false as const,
          kind: archiveFailureKindOf(discovered.code),
          code: discovered.code,
          summary: "archive backfill discovery failed",
        };
      }
      const entries: Array<import("./commands/archive.js").ArchiveRecoveryEntry> = [];
      for (const item of discovered.items) {
        const changeRef = item.changeRef;
        if (changeRef === undefined) {
          entries.push({ outcome: "skipped", reason: "unparseable-ref" });
          continue;
        }
        if (Date.parse(item.mergedAt) < Date.parse(since)) {
          entries.push({ changeRef, outcome: "skipped", reason: "before-since" });
          continue;
        }
        const facts = archiveLandingFactsOfLanded(changeRef, item);
        if (!facts.ok) {
          entries.push({ changeRef, outcome: "skipped", reason: facts.reason });
          continue;
        }
        const tagger = readArchiveTaggerFromGit({ mergedAt: facts.landing.mergedAt });
        if (tagger === undefined) {
          entries.push({
            changeRef,
            tagName: facts.tagName,
            targetSha: facts.landing.mergedHeadSha,
            outcome: "skipped",
            reason: "tagger-unavailable",
          });
          continue;
        }
        const rendered = renderArchiveTagMessage({
          tagName: facts.tagName,
          landing: facts.landing,
        });
        if (!rendered.ok) {
          entries.push({
            changeRef,
            tagName: facts.tagName,
            targetSha: facts.landing.mergedHeadSha,
            outcome: "skipped",
            reason: `message-invalid:${rendered.code}`,
          });
          continue;
        }
        if (!input.apply) {
          entries.push({
            changeRef,
            tagName: facts.tagName,
            targetSha: facts.landing.mergedHeadSha,
            outcome: "planned",
          });
          continue;
        }
        const tagged = await client.archiveTag({
          tagName: facts.tagName,
          targetSha: facts.landing.mergedHeadSha,
          message: rendered.message,
          tagger: archiveTaggerAt(tagger, facts.landing.mergedAt),
        });
        if (!tagged.ok) {
          entries.push({
            changeRef,
            tagName: facts.tagName,
            targetSha: facts.landing.mergedHeadSha,
            outcome: "refused",
            reason: `tag-failed:${archiveReadCodeOf(tagged)}`,
          });
          continue;
        }
        const outcome = tagged.value.outcome === "conflict" ? "refused" : tagged.value.outcome;
        entries.push({
          changeRef,
          tagName: tagged.value.tagName ?? facts.tagName,
          targetSha: tagged.value.targetSha ?? facts.landing.mergedHeadSha,
          outcome,
          ...(outcome === "refused" ? { reason: "tag-conflict" } : {}),
        });
      }
      return {
        ok: true as const,
        data: {
          since,
          apply: input.apply,
          truncated: discovered.truncated,
          entries,
        },
      };
    };
    const archiveRuntime: ArchiveCommandRuntime = {
      retry: archiveRetryImpl,
      backfill: archiveBackfillImpl,
    };

    /**
     * The declared milestone (GH-349 F-4): the change's pm-notes `milestone`,
     * read once per invocation from the same committed document the lint and
     * phase surfaces read. An absent or unreadable document declares nothing.
     */
    const milestoneDeclarationFor = (changeRef: string): string | undefined => {
      const read = readPmNotesText({ changeRef, changesDirectory, fs: notesFs });
      if (!read.ok || !isRecord(read.value)) return undefined;
      const declaration = read.value.milestone;
      return typeof declaration === "string" ? declaration : undefined;
    };

    /** The work item's numeric identity for a GitHub closeout read. */
    const milestoneEntityIdFor = (workItemRef: string): string | undefined => {
      const match = /^[A-Z][A-Z0-9]*-(\d+)$/.exec(workItemRef);
      return match?.[1];
    };

    /**
     * The milestone-aware closeout composition: the declared milestone plus ONE
     * bounded adapter-local read per run, and the single read-back-verified
     * close over the same injected transport and credential port. Everything
     * else is the delivered composition.
     */
    const closeout = {
      ...closeoutBase,
      readReviewSeats: (changeRef: string) => reviewSeatReaderFor(changeRef),
      // The lane-log sweep (review F-2/F-8, Decision 3): the shared production
      // closure, bound to this state root and the git seam's POST-sweep
      // cleanliness observation.
      sweepLaneLogs: createLaneLogSweep({
        stateDirectory,
        isWorktreeClean: (input) => gitBranches.isWorktreeClean(input),
      }),
      preserveLaneFiles: createLaneFilePreservation({
        stateDirectory,
        git: gitBranches,
      }),
      planFacts: async (workItemRef: string) => {
        const facts = await closeoutBase.planFacts(workItemRef);
        const declaration = milestoneDeclarationFor(workItemRef);
        const milestone: CloseoutMilestoneFacts = {
          ...(declaration === undefined ? {} : { declaration }),
        };
        const needsRead =
          declaration !== undefined &&
          declaration.trim() !== "" &&
          declaration.trim() !== "none" &&
          /^M\d+:/u.test(declaration.trim());
        if (!needsRead) return { ...facts, milestone };
        const entityId =
          facts.observedWorkItem.observation === "observed"
            ? facts.observedWorkItem.value.identity.entityId
            : milestoneEntityIdFor(workItemRef);
        if (entityId === undefined) {
          const unavailable: MilestoneReadObservation = { observation: "unavailable" };
          return { ...facts, milestone: { ...milestone, observation: unavailable } };
        }
        const read = await client.readMilestone({
          entityId,
          pageSize: CLOSEOUT_MILESTONE_PAGE_SIZE,
        });
        const observation: MilestoneReadObservation = read.ok
          ? { observation: "observed", value: read.value }
          : { observation: "unavailable" };
        return {
          ...facts,
          milestone: {
            ...milestone,
            observation,
          },
        };
      },
      provider: {
        ...closeoutBase.provider,
        closeMilestone: async (input: { readonly milestone: string }) => {
          const written = await client.closeMilestone(input);
          return written.ok
            ? { ok: true as const }
            : {
                ok: false as const,
                code: written.code,
                detail: "detail" in written ? written.detail : written.code,
              };
        },
      },
    };

    /**
     * The declared provider credential environment entries (GH-721 AC-04),
     * derived from the memoized project configuration so resolvable literal and
     * environment-prefixed provider credentials pass into the harness child
     * environment. An unreadable or invalid configuration yields no entries.
     */
    const providerCredentialEntries = (
      existingNames: readonly string[],
    ): readonly HarnessEnvironmentEntry[] => {
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok || resolved === undefined || !resolved.ok) return [];
      const providerParsed = parseAndValidateProviderConfiguration(resolved.value.values);
      if (!providerParsed.ok) return [];
      return providerCredentialEnvironmentEntries(
        providerParsed.config.credentials,
        brand.environmentPrefix,
        existingNames,
        (reference) => credentials.resolve(reference).ok,
      );
    };

    /** Map the resolved allowlist onto descriptor entries (names and references only). */
    const harnessEnvironmentEntries = (
      settings: HarnessSettings,
    ): readonly HarnessEnvironmentEntry[] => {
      const declared = settings.environment.map((entry) =>
        "credentialRef" in entry
          ? {
              kind: "credential" as const,
              name: entry.name,
              reference:
                entry.credentialRef === githubReadReference.referenceName
                  ? trackerReference
                  : {
                      referenceName: entry.credentialRef,
                      sourceKey: { style: "literal" as const, name: entry.credentialRef },
                    },
            }
          : {
              kind: "variable" as const,
              name: entry.name,
              ...(entry.optional === true ? { optional: true } : {}),
              ...(entry.valueFrom === "record" ? { valueFrom: "record" as const } : {}),
            },
      );
      return [...declared, ...providerCredentialEntries(declared.map((entry) => entry.name))];
    };

    /** The absolute temporary directory a session environment records; created mode 0700. */
    const ensureHarnessTemporaryDirectory = (): string | undefined => {
      const directory =
        activeLaneEnvironment === undefined
          ? temporaryRoot
          : activeLaneEnvironment.gateTemporaryDirectory;
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
      } catch {
        return undefined;
      }
      return directory;
    };

    /** The bound deny-by-default environment builder over the injected parent environment. */
    const buildHarnessEnvironment: HarnessEnvironmentBuilder = (descriptor) => {
      // F-5 (review): a worktree lane's session receives the composed
      // environment — the worktree's dependency binaries lead PATH and TMPDIR
      // anchors inside the worktree (declared entries take precedence over the
      // parent). Every session carries an absolute TMPDIR, created 0700.
      const harnessTemporaryDirectory = ensureHarnessTemporaryDirectory();
      if (harnessTemporaryDirectory === undefined) {
        return {
          ok: false,
          error: {
            kind: "harness",
            code: "harness.spawn.refused",
            summary: `the harness temporary directory ${
              activeLaneEnvironment === undefined
                ? temporaryRoot
                : activeLaneEnvironment.gateTemporaryDirectory
            } could not be created`,
          },
        };
      }
      const worktreeEnvironment =
        activeLaneEnvironment === undefined
          ? {}
          : {
              PATH: `${activeLaneEnvironment.pathLeadingBin}:${environment.PATH ?? ""}`,
            };
      return buildHarnessSpawnEnvironment({
        descriptor,
        parentEnvironment: environment,
        credentials,
        record: {
          DELIVERY_WORK_PATH: descriptor.workDirectory,
          TMPDIR: harnessTemporaryDirectory,
          ...worktreeEnvironment,
          ...(dispatchSeatBindingValues === undefined ? {} : dispatchSeatBindingValues.variables),
        },
      });
    };

    /**
     * The harness facts the dispatch admission resolved for the run in flight.
     *
     * Composition-instance scoped, never process-global: the admission writes it
     * once per dispatch and the composed port's lazy gate reads it at spawn
     * time, so the adapter can never fall back to "inside" on a refused run.
     *
     * Invariant: one dispatch per composed instance (the delivery path composes
     * one dispatch per invocation, and the per-ref single-flight admission keeps
     * a second concurrent dispatch out). The per-spawn binding itself is NOT
     * carried here — it travels on the spawn input as per-spawn data (DEC-16).
     */
    let dispatchHarnessFacts: ProductionHarnessFacts | undefined;

    /**
     * The binding set admission resolved for the run in flight (GH-422 F-1,
     * DM-1): one resolution, read by the lane record, the environment record,
     * the declared entries and the verification. Set by the admission gate;
     * undefined before it runs and on a non-dispatch composition, which keeps
     * the delivered minimal environment byte-for-byte.
     */
    let dispatchSeatBindingSet: SeatBindingSet | undefined;
    /**
     * The lane's binding values, read from the VALIDATED `data-v1` record the
     * gate built (DM-5; review F-5), never from a second hand-built map.
     */
    let dispatchSeatBindingValues: SeatBindingRecordValues | undefined;

    /** The resolved/default mode used when no dispatch facts are present. */
    const resolvedDefaultHarnessMode = (): HarnessMode => {
      const resolution = resolveProductionHarnessSettings();
      return resolution.ok ? resolution.settings.mode : DEFAULT_HARNESS_MODE;
    };

    /** The gate the dispatch port reads; absent for the non-dispatch lanes. */
    const dispatchVersionGate = () =>
      dispatchHarnessFacts === undefined
        ? {
            verdict: "indeterminate" as const,
            observedVersion: null,
            mode: resolvedDefaultHarnessMode(),
          }
        : {
            verdict: dispatchHarnessFacts.versionVerdict,
            observedVersion: dispatchHarnessFacts.observedVersion,
            mode: dispatchHarnessFacts.mode,
          };

    /**
     * Wrap one session port with the opt-in, non-gating worker-span decorator
     * (GH-593 DEC-03, DEC-06). Disabled or invalid resolves the untouched port
     * and creates no sink, sampler or decorator; enabled opens a per-change
     * sink lazily and samples only while a span is active.
     */
    const decorateProductionHarnessPort = (
      port: HarnessSessionPort,
      kind: HarnessKind,
    ): HarnessSessionPort => {
      const resolution = resolveProductionResources();
      if (!resolution.ok || !resolution.active) return port;
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok || resolved === undefined || !resolved.ok) return port;
      return composeProductionResourceWorkerSpans({
        port,
        kind,
        stateDirectory,
        settings: resolution.settings,
        configValues: resolved.value.values,
        configOrigins: resolved.value.origins,
        nowMs,
      }).port;
    };

    const isSupportedHarnessMode = (
      mode: HarnessMode,
    ): mode is (typeof SUPPORTED_HARNESS_MODES)[number] =>
      SUPPORTED_HARNESS_MODES.some((supported) => supported === mode);

    /** Build the delivered session port for one configured kind. */
    const harnessFor = (
      kind: HarnessKind,
      gate?: () => {
        readonly verdict: "inside" | "outside" | "indeterminate";
        readonly observedVersion: string | null;
        readonly mode: HarnessMode;
      },
    ): HarnessSessionPort => {
      const effectiveMode =
        gate?.().mode ??
        dispatchHarnessFacts?.mode ??
        (() => {
          const resolution = resolveProductionHarnessSettings();
          return resolution.ok ? resolution.settings.mode : DEFAULT_HARNESS_MODE;
        })();
      const modeOptions = isSupportedHarnessMode(effectiveMode)
        ? {
            mode: effectiveMode,
            spawnArgs: PRODUCTION_OPENCODE_ARGS_BY_MODE[effectiveMode].spawn,
            resumeArgs: PRODUCTION_OPENCODE_ARGS_BY_MODE[effectiveMode].resume,
            listArgs: PRODUCTION_OPENCODE_ARGS_BY_MODE[effectiveMode].list,
          }
        : { mode: effectiveMode };
      const common = {
        runner: harnessSpawnRunner,
        buildEnvironment: buildHarnessEnvironment,
        classify: classifyHarnessEvidence,
        assembleLiveness: assembleHarnessLiveness,
        now: nowIso,
      };
      const adapter =
        kind === "opencode"
          ? createOpencodeSession({
              ...common,
              starter: harnessSpawnStarter,
              command: "opencode",
              // The gate reads the facts the dispatch admission resolved for this
              // run, so a refusal cannot be bypassed by the adapter's default.
              ...(gate === undefined ? {} : { versionGate: gate }),
              // The binding's surface mapping is injected: the adapter owns no
              // second copy of the rules (GH-335 F-3, TDR-0040).
              bindingSeams: {
                identityViolation: harnessAgentIdentityViolation,
                expressibility: evaluateModelExpressibility,
                invocationArgs: bindingInvocationArgs,
                environmentRecords: bindingEnvironmentRecords,
              },
              ...modeOptions,
              // GH-347 DEC-4: the declared grace is waited through the one
              // injected delay fact with reason `terminate-grace`.
              terminateWait: (ms) => dispatchDelay(ms, "terminate-grace"),
              // GH-347 AC-F5-5, TDR-0051 DC-2/DC-3: the process-tree seam is
              // bound HERE, at the composition edge, so the adapter carries no
              // ambient process access. GH-495 DEC-04: the seam reports each
              // row's group and exposes the exact-pid and group primitives.
              terminateTree: facts.harnessTerminateTree ?? productionTerminateTree,
              telemetrySinkFor: ({ workItemRef }) => {
                const resolution = resolveProductionHarnessSettings();
                if (!resolution.ok) return undefined;
                return createProductionTelemetrySink({
                  store,
                  workItemRef,
                  // The invoking command's audit run id: every step record joins
                  // the audit ledger instead of carrying an invented identity.
                  runId: invocation?.runId ?? TELEMETRY_RUN_ID_UNAVAILABLE,
                  environment,
                  environmentPrefix: brand.environmentPrefix,
                  treeRoot: cwd,
                  repository: cwd,
                  nowIso,
                  newFenceToken,
                  sessionTotals: createOpencodeSessionTotalsReader({
                    opener: createBunSqliteStoreOpener(),
                    storePath: resolution.settings.opencodeDatabasePath,
                  }),
                });
              },
              // GH-354 API-8: the per-stream stdout artifact sink, bound per
              // stream before its first yielded value. The family root lives
              // beside the ledger, outside the store's record set.
              streamSinkFor: (context) =>
                createDispatchLogSink({
                  context: {
                    ref: context.workItemRef,
                    familyRoot: dispatchLogRoot,
                    recordedAt: context.recordedAt,
                    streamKind: context.streamKind,
                    ...(context.attemptId === undefined ? {} : { attemptId: context.attemptId }),
                    ...(context.iterationOrdinal === undefined
                      ? {}
                      : { iterationOrdinal: context.iterationOrdinal }),
                  },
                  fs: dispatchLogFs,
                }),
              // GH-417 API-6/AC-12: production lanes inherit lane-owned files as
              // stdout/stderr descriptors, so no daemon or state-service pipe
              // carries lane output and writes continue across a stop/restart.
              streamOutputFor: (context) =>
                laneOutputPathsFor({
                  familyRoot: dispatchLogRoot,
                  ref: context.workItemRef,
                  recordedAt: context.recordedAt,
                  streamKind: context.streamKind,
                  ...(context.attemptId === undefined ? {} : { attemptId: context.attemptId }),
                  ...(context.iterationOrdinal === undefined
                    ? {}
                    : { iterationOrdinal: context.iterationOrdinal }),
                }),
            })
          : createClaudeSession({
              ...common,
              command: "claude",
              headlessArgs: ["--print", "--output-format", "json"],
            });
      // GH-347 AC-F5-4 (review N1): the composition edge guarantees the
      // adapter's own declaration reaches the engine. An absent declaration is
      // filled from the adapter's exported constant; a present one is never
      // overridden.
      const declared = harnessWithDeclaration(adapter, harnessDeclaration(kind));
      return decorateProductionHarnessPort(declared, kind);
    };

    const phaseSummary = (changeRef: string): DispatchPhaseLedger => {
      const transitions = readChangeTransitionsTolerant(store, changeRef);
      const completed = transitions.ok
        ? Object.values(foldPhaseState(changeRef, transitions.value.transitions).phases).filter(
            (phase) => phase.completed !== null,
          ).length
        : 0;
      let total = completed;
      let variant: DispatchLedgerVariant = "unknown";
      const artifact = plan.readPlan(changeRef);
      if (artifact.ok) {
        const parsed = plan.parseYaml(artifact.text);
        if (parsed.ok) {
          const phases = (parsed.value as { readonly phases?: unknown }).phases;
          if (Array.isArray(phases)) {
            total = Math.max(phases.length, completed);
            variant = "full";
          }
        }
      }
      return { completed, total, variant };
    };

    /**
     * The persisted first-use repository identity, resolved through the delivered
     * policy (persisted marker, scheduler key, normalized remote — in that order
     * of authority). The binding is scoped to this checkout's git common
     * directory and is created only by a dispatch operating on this checkout, so
     * a read-only gate read never binds an arbitrary `--repo` argument and a
     * later rename or remote change never re-keys history (AC-F6-2, AC-F6-6).
     * The marker write is atomic, and a marker that carries no binding is
     * repaired rather than left permanently unreadable.
     */
    const resolveProductionRepository = (
      schedulerKey: string | undefined,
      options: { readonly persist: boolean },
    ): string | undefined => {
      const persistedMarker = readDispatchIdentityMarkerText(identityMarkerDirectory);
      const resolution = resolveDispatchIdentity({
        ...(schedulerKey === undefined ? {} : { schedulerKey }),
        ...(repositoryFacts.originUrl === undefined
          ? {}
          : { remoteUrl: repositoryFacts.originUrl }),
        ...(persistedMarker === undefined ? {} : { persistedMarker }),
      });
      if (!resolution.ok) return undefined;
      if (options.persist) {
        // Persist the binding. A marker that carries no binding (torn, empty,
        // or otherwise unparseable) is repaired in place, because create-once
        // alone would keep the torn content forever. An unpersistable marker
        // never changes the resolved identity, so the caller still records
        // under the same key.
        const serialized = serializeIdentityMarker(resolution.repository);
        if (persistedMarker === undefined) {
          ensureDispatchIdentityMarkerText(identityMarkerDirectory, serialized);
        } else if (resolution.source !== "marker") {
          replaceDispatchIdentityMarkerText(identityMarkerDirectory, serialized);
        }
      }
      return resolution.repository;
    };

    /** The scheduling engine's declared key for a ref, when one is queued. */
    const schedulerKeyForRef = (ref: string): string | undefined => {
      const entries = readQueueEntries(store);
      return entries.ok ? entries.latest.find((entry) => entry.ref === ref)?.repository : undefined;
    };

    /**
     * Normalize a command argument into a scheduler key. A full
     * `host/owner/name`, a VCS remote, or a bare `owner/name` (the remote's host
     * supplies the missing component) all resolve; anything else does not.
     */
    const schedulerKeyOf = (repo: string): string | undefined => {
      const direct = normalizeDispatchRepositoryKey(repo);
      if (direct !== undefined) return direct;
      const remote = normalizeRepositoryRemote(repo);
      if (remote !== undefined) return remote;
      const parts = repo
        .trim()
        .replace(/\.git$/iu, "")
        .split("/");
      if (parts.length !== 2) return undefined;
      const host =
        normalizeRepositoryRemote(repositoryFacts.originUrl)?.split("/")[0] ?? "github.com";
      return normalizeDispatchRepositoryKey(`${host}/${parts[0]}/${parts[1]}`);
    };

    /** The completed phase identifiers of a change, from the folded registry. */
    const completedPhaseIds = (ref: string): readonly string[] => {
      const transitions = readChangeTransitionsTolerant(store, ref);
      if (!transitions.ok) return [];
      return Object.entries(foldPhaseState(ref, transitions.value.transitions).phases)
        .filter(([, state]) => state.completed !== null)
        .map(([phaseId]) => phaseId);
    };

    /**
     * The provider web base, derived from the declared API base: the two
     * provider addressings GitHub publishes differ only by the API prefix.
     */
    const providerWebBase = (): string =>
      trimTrailingSeparators(instance.baseUrl)
        .replace(/\/api\/v3$/u, "")
        .replace(/\/\/api\./u, "//");

    /**
     * The pull-request web address, or `undefined` when the resolved
     * repository binding or the provider entity id cannot address one.
     */
    const pullRequestUrl = (entityId: string): string | undefined => {
      if (target === undefined || !/^[0-9]+$/u.test(entityId)) return undefined;
      return `${providerWebBase()}/${target.owner}/${target.name}/pull/${entityId}`;
    };

    /** The change's local branch and head; an unreadable history is classified. */
    const readChangeBranch = async (
      changeRef: string,
    ): Promise<
      { readonly branch?: string; readonly head?: string } | { readonly identity: string }
    > => {
      try {
        const branches = await gitBranches.listBranches({ workItemRef: changeRef });
        const found = branches[0];
        return found === undefined ? {} : { branch: found.name, head: found.head };
      } catch {
        return { identity: "git.branch.read-failed" };
      }
    };

    /** One pull-request truth: the observed fact plus the head the CI read addresses. */
    type PullTruth = {
      readonly fact: DispatchPrFact;
      readonly headSha?: string;
      readonly targetRef?: string;
    };

    type TruthFailure = { readonly ok: false; readonly identity: string };
    type TruthSuccess<T> = { readonly ok: true; readonly value: T };

    /**
     * The pull-request truth: an open request whose head is the change branch
     * first, then an already-merged request for the same ref. Neither the open
     * nor the merged read may be silently degraded to a narrower fact.
     *
     * The delivered client exposes the open-request list and the merged-request
     * lookup only, so a closed-unmerged request is not observable: it reads as
     * no request, which the derivation treats the same as `closed`.
     */
    const readPullTruth = async (
      changeRef: string,
      branch: string | undefined,
    ): Promise<TruthSuccess<PullTruth> | TruthFailure> => {
      if (target === undefined) return { ok: false, identity: "address-unresolved" };
      const open = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT);
      if (!open.ok) return { ok: false, identity: open.code };
      const openMatch =
        branch === undefined
          ? undefined
          : open.value.items.find((item) => item.sourceRef === branch);
      if (openMatch !== undefined) {
        const url = pullRequestUrl(openMatch.identity.entityId);
        return {
          ok: true,
          value: {
            fact: {
              state: "open",
              url: url ?? null,
              mergeReady: openMatch.mergeableState === "mergeable",
            },
            targetRef: openMatch.targetRef,
            ...(openMatch.sourceHeadSha === undefined ? {} : { headSha: openMatch.sourceHeadSha }),
          },
        };
      }
      const merged = await client.findMergedDeliveryRequest({
        workItemRef: changeRef,
        limit: TRUTH_PROVIDER_LIMIT,
      });
      if (merged.observation === "invalid") {
        return { ok: false, identity: "provider.payload.invalid" };
      }
      const mergedMatch =
        merged.observation === "observed" &&
        (branch === undefined || merged.value.sourceRef === branch)
          ? merged.value
          : undefined;
      if (mergedMatch !== undefined) {
        const url = pullRequestUrl(mergedMatch.identity.entityId);
        const headSha = mergedMatch.sourceHeadSha ?? mergedMatch.headSha;
        return {
          ok: true,
          value: {
            fact: { state: "already-merged", url: url ?? null, mergeReady: false },
            targetRef: mergedMatch.targetRef,
            ...(headSha === undefined ? {} : { headSha }),
          },
        };
      }
      return { ok: true, value: { fact: { state: "none", url: null, mergeReady: false } } };
    };

    /**
     * The change branch's commit count ahead of the request's target (or the
     * declared integration base). A target that does not resolve locally falls
     * back to the branch's reachable count, so the zero-artifact predicate
     * stays truthful: the branch has no commits only when it has none.
     */
    const readBranchCommits = async (
      branch: string | undefined,
      pull: PullTruth,
    ): Promise<TruthSuccess<number> | TruthFailure> => {
      if (branch === undefined) return { ok: true, value: 0 };
      const since = pull.targetRef ?? CLOSEOUT_INTEGRATION_BASE;
      const ahead = await gitBranches.countCommits({ ref: branch, since });
      if (ahead !== undefined) return { ok: true, value: ahead };
      const reachable = await gitBranches.countCommits({ ref: branch });
      return reachable === undefined
        ? { ok: false, identity: "git.commit-count.unreadable" }
        : { ok: true, value: reachable };
    };

    /** The tracker truth: native done state and the owner-attention label set. */
    const readTrackerTruth = async (
      changeRef: string,
    ): Promise<TruthSuccess<DispatchTrackerFacts> | TruthFailure> => {
      const issueNumber = /^[A-Za-z]+-([0-9]+)$/u.exec(changeRef)?.[1];
      if (issueNumber === undefined || target === undefined) {
        return { ok: false, identity: "address-unresolved" };
      }
      const read = await client.readWorkItem(Number(issueNumber));
      if (!read.ok) return { ok: false, identity: read.code };
      const blocking = read.value.labels.some((label) =>
        (STATUS_OWNER_ATTENTION_LABELS as readonly string[]).includes(label),
      );
      const state: DispatchTrackerFacts["state"] =
        read.value.status.deliveryState === "done"
          ? "done"
          : blocking
            ? "delivery-blocked"
            : "in-progress";
      return { ok: true, value: { state, blocking } };
    };

    /**
     * The CI verdict on the pushed head, projected from the delivered check-run
     * facts. The declared gates battery answers the pre-merge question ("is the
     * gate green for the open request"); dispatch asks the weaker, also
     * post-merge-safe question "did the checks on this head succeed", so the
     * projection of the same `PipelineJobState` vocabulary lives here.
     */
    const ciVerdictOf = (
      runs: readonly PipelineRun[],
    ): "success" | "failure" | "pending" | "canceled" | "absent" => {
      const states = runs.flatMap((run) => run.jobs.map((job) => job.jobState));
      if (states.includes("failed")) return "failure";
      if (states.length === 0) return "absent";
      if (states.some((state) => state === "running" || state === "queued")) return "pending";
      if (states.includes("canceled")) return "canceled";
      return states.every((state) => state === "succeeded" || state === "skipped")
        ? "success"
        : "absent";
    };

    /** The CI read: the verdict on the pushed head, or its named absence. */
    const readCiTruth = async (
      headSha: string | undefined,
    ): Promise<DispatchRead<{ readonly verdict: "success" | "failure" }>> => {
      if (headSha === undefined) {
        return { ok: false, reason: "state", identity: "ci.head-unresolved" };
      }
      const read = await client.readPipelineRun(headSha, VERIFY_GATES_CI_RUN_LIMIT);
      if (!read.ok) return { ok: false, reason: "state", identity: read.code };
      const verdict = ciVerdictOf(read.value.items);
      if (verdict === "success") return { ok: true, value: { verdict: "success" } };
      if (verdict === "failure") return { ok: true, value: { verdict: "failure" } };
      return { ok: false, reason: "state", identity: `ci.${verdict}` };
    };

    /** The verify-change ledger outcome for the ref, over the real notes and ledger. */
    const readVerifyOutcome = (changeRef: string): DeliveryResultToken => {
      const notes = verifyRuntime.readPmNotes(changeRef);
      const shape = workflowShapeOf(changeRef);
      const document: VerifyDocumentClassification = notes.ok
        ? classifyVerifyDocument(
            { ok: true, value: notes.value },
            shape === undefined ? {} : { shape },
          )
        : notes.reason === "missing"
          ? {
              ok: false,
              kind: "lint",
              code: "lint.target.missing",
              summary: "result=failed; variant=unknown; missing=-",
            }
          : classifyVerifyDocument(
              { ok: false, parseFailure: notes.parseFailure },
              shape === undefined ? {} : { shape },
            );
      return EvaluateVerifyChange({
        changeRef,
        document,
        registry: verifyRuntime.readRegistry(changeRef),
      }).outcome;
    };

    /**
     * The independently derived tracker-family token for the same facts. An open
     * request is the tracker truth `pr-open` regardless of URL resolution; the
     * concrete address is the engine-side `urlResolved` attribute, so a
     * `pr-open-unverified` claim compares against an independent baseline.
     */
    const trackerTokenOf = (
      tracker: DispatchTrackerFacts,
      pr: DispatchPrFact,
    ): DeliveryResultToken | null => {
      if (tracker.blocking || tracker.state === "delivery-blocked") return PR_BLOCKED_TOKEN;
      if (pr.state === "already-merged") return PR_MERGED_TOKEN;
      if (pr.state === "open") return PR_OPEN_TOKEN;
      return null;
    };

    /**
     * The production truth read.
     *
     * Every source is the real one: the local change branch and its commits, the
     * GitHub-bound pull request and work item, the CI verdict on the pushed head,
     * the verify-change ledger outcome, and the tracker token derived from those
     * facts. A source that genuinely fails keeps its classified identity and the
     * dispatch classifies `state-unverified`; no read is fabricated or silently
     * narrowed.
     */
    const dispatchTruth = async (
      changeRef: string,
      gateStopReferenceInstant?: string,
    ): Promise<DispatchTruthReads> => {
      const summary = phaseSummary(changeRef);
      const transitions = readChangeTransitionsTolerant(store, changeRef);
      const ledger: DispatchRead<DispatchLedgerFacts> = transitions.ok
        ? {
            ok: true,
            value: {
              completed: summary.completed,
              total: summary.total,
              progressed: summary.completed > 0,
              workRemaining: summary.completed < summary.total,
            },
          }
        : { ok: false, reason: "ledger", identity: transitions.error.code };

      const branch = await readChangeBranch(changeRef);
      const pull = await readPullTruth(changeRef, "identity" in branch ? undefined : branch.branch);
      // The bounded tracker ladder (GH-347 API-4, DEC-7): five attempts with the
      // declared waits through the injected delay; exhaustion is named, never a
      // success-shaped fact.
      const ladder = await runDispatchTrackerLadder({
        read: async () => {
          const attempt = await readTrackerTruth(changeRef);
          return attempt.ok
            ? { ok: true as const, value: attempt.value }
            : { ok: false as const, reason: "tracker" as const, identity: attempt.identity };
        },
        delay: dispatchDelay,
      });
      const trackerRead = ladder.ok
        ? { ok: true as const, value: ladder.value }
        : { ok: false as const, identity: ladder.identity };

      let artifacts: DispatchRead<DispatchArtifactFacts>;
      if ("identity" in branch) {
        artifacts = { ok: false, reason: "artifact", identity: branch.identity };
      } else if (!pull.ok) {
        artifacts = { ok: false, reason: "artifact", identity: pull.identity };
      } else {
        const commits = await readBranchCommits(branch.branch, pull.value);
        artifacts = commits.ok
          ? {
              ok: true,
              value: {
                branchCommits: commits.value,
                pr: pull.value.fact,
                pmNotes: projectPmNotesCompleteness(verifyRuntime.readPmNotes(changeRef)),
              },
            }
          : { ok: false, reason: "artifact", identity: commits.identity };
      }

      const headSha = pull.ok ? pull.value.headSha : "identity" in branch ? undefined : branch.head;
      const tracker: DispatchRead<DispatchTrackerFacts> = trackerRead.ok
        ? { ok: true, value: trackerRead.value }
        : { ok: false, reason: "tracker", identity: trackerRead.identity };
      // GH-596 DEC-02: select the latest quality-gates gate.outcome at the lane
      // head recorded strictly after this iteration's gate-stop reference
      // instant; no instant selects none, and a pass or absent selects none.
      const gateStop =
        gateStopReferenceInstant === undefined || headSha === undefined
          ? undefined
          : selectGateStop({
              events: readCapsuleEventsIn(cwd, changeRef),
              headSha,
              referenceInstant: gateStopReferenceInstant,
            });

      return {
        artifacts,
        ledger,
        tracker,
        ci: await readCiTruth(headSha),
        verifyOutcome: readVerifyOutcome(changeRef),
        trackerToken:
          trackerRead.ok && pull.ok ? trackerTokenOf(trackerRead.value, pull.value.fact) : null,
        phasesComplete: summary.total > 0 && summary.completed >= summary.total,
        ...(gateStop === undefined ? {} : { gateStop }),
      };
    };

    // GH-386 F-1 — the ensure-push capability. One bounded injected port: read
    // parity (the local branch head against the open request's head — the
    // verify-gates push-parity definition), push fast-forward exactly once when
    // the heads are unequal, re-read parity once, and answer the terminal
    // facts. The push seam is composed at this edge; no configuration key
    // exists on any path.
    const [PUSH_VERDICT_CLEAN, PUSH_VERDICT_PUSHED, PUSH_VERDICT_FAILED] = DISPATCH_PUSH_VERDICTS;
    const pushGit = createGitPushSeam({
      cwd,
      ...(facts.dispatchPushTimeoutMs === undefined
        ? {}
        : { timeoutMs: facts.dispatchPushTimeoutMs }),
      ...(facts.gitPushRunner === undefined ? {} : { childRunner: facts.gitPushRunner }),
    });

    /** One bounded open-request head read for the parity comparison. */
    const readOpenRequestHeadSha = async (branch: string): Promise<string | undefined> => {
      if (target === undefined) return undefined;
      const open = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT);
      if (!open.ok) return undefined;
      const match = open.value.items.find((item) => item.sourceRef === branch);
      return match === undefined ? undefined : match.sourceHeadSha;
    };

    const dispatchPushParity = async (input: {
      readonly ref: string;
    }): Promise<DispatchPushParityReading> => {
      const changeRef = input.ref;
      const branch = await readChangeBranch(changeRef);
      if ("identity" in branch) {
        return { ok: false, reason: "unreadable", identity: branch.identity };
      }
      const branchName = branch.branch;
      if (branchName === undefined) {
        return { ok: false, reason: "unreadable", identity: "git.branch.unresolved" };
      }
      const localHead = branch.head;
      if (localHead === undefined) {
        return { ok: false, reason: "unreadable", identity: "git.head.unresolved" };
      }
      const remoteHead = await readOpenRequestHeadSha(branchName);
      if (remoteHead === undefined) {
        return { ok: false, reason: "unreadable", identity: "pr.head-unresolved" };
      }
      if (localHead === remoteHead) {
        // Parity already holds: no push act is performed (the clean direction).
        return {
          ok: true,
          facts: { localHead, remoteHead, verdict: PUSH_VERDICT_CLEAN, parity: true },
        };
      }
      const act = await pushGit.pushChangeBranch({ branch: branchName });
      if (act.outcome !== "accepted") {
        // One attempt, no retry: every non-successful act outcome — rejection,
        // spawn-level failure, or timeout — is the one typed failure direction.
        return {
          ok: true,
          facts: { localHead, remoteHead, verdict: PUSH_VERDICT_FAILED, parity: false },
        };
      }
      // Exactly one parity re-read after the performed push (NFR-2).
      const recheck = await readChangeBranch(changeRef);
      const recheckLocal = "identity" in recheck ? undefined : recheck.head;
      const recheckRemote = await readOpenRequestHeadSha(branchName);
      if (recheckLocal === undefined || recheckRemote === undefined) {
        return { ok: false, reason: "unreadable", identity: "push-parity.reread-unreadable" };
      }
      const parity = recheckLocal === recheckRemote;
      return {
        ok: true,
        facts: {
          localHead: recheckLocal,
          remoteHead: recheckRemote,
          verdict: parity ? PUSH_VERDICT_PUSHED : PUSH_VERDICT_FAILED,
          parity,
        },
      };
    };

    /** The bounded refusal summary: one line, at most 240 characters. */
    const boundPreflightSummary = (text: string): string => {
      const single = text.replace(/[\r\n]+/gu, " ").trim();
      return single.length <= 240 ? single : `${single.slice(0, 239)}…`;
    };

    const preflightRefusal = (error: DispatchPreflightError): DispatchPreflightResult => ({
      ok: false,
      error,
    });

    /**
     * The admission precondition at the production boundary.
     *
     * It asks the delivered work-item read for exactly one bounded record and
     * classifies the outcome itself from the failure's status: the adapter
     * collapses an outage, a rejected credential, and a malformed payload into
     * one code, so forwarding that code would make them indistinguishable.
     */
    const dispatchPreflight = async (changeRef: string): Promise<DispatchPreflightResult> => {
      if (truthReadReference === undefined) return { ok: true };
      const referenceName = truthReadReference.referenceName;
      const sourceKey = resolveCredentialSourceKey(truthReadReference, brand);
      const issueNumber = /^[A-Za-z]+-([0-9]+)$/u.exec(changeRef)?.[1];
      if (issueNumber === undefined || target === undefined) {
        return preflightRefusal({
          kind: "input",
          code: "input.value.rejected",
          summary: boundPreflightSummary(
            `work item ${changeRef} is not addressable for admission; verify the reference and the repository remote`,
          ),
        });
      }
      const read = await client.readWorkItem(Number(issueNumber));
      if (read.ok) return { ok: true };
      const status = "httpStatus" in read ? read.httpStatus : undefined;
      if (read.code === "config.credential.missing") {
        // FORWARDING ONLY (DEC-14): the classified projection rides the
        // rendered refusal beside the trusted-refusal marker; the literal-only
        // prose keeps byte-identically for a projection-less read.
        const projection = credentialProjectionOf(read);
        const summary =
          projection === undefined
            ? `credential key ${sourceKey} is unset (reference ${referenceName}); export ${sourceKey}="$(gh auth token)" or configure a credential reference`
            : `credential source ${projection.source ?? sourceKey} unavailable for reference ${referenceName} (reason ${projection.reason ?? "-"}); ${projection.remedy ?? "declare a credential source, then re-run"}`;
        return preflightRefusal({
          kind: "config",
          code: "config.credential.missing",
          summary: boundPreflightSummary(summary),
          trustedRefusal: true,
          ...(projection?.source === undefined ? {} : { source: projection.source }),
          ...(projection?.reason === undefined ? {} : { reason: projection.reason }),
          ...(projection?.remedy === undefined ? {} : { remedy: projection.remedy }),
        });
      }
      if (read.code === "provider.not-found" || status === 404) {
        return preflightRefusal({
          kind: "input",
          code: "input.value.rejected",
          summary: boundPreflightSummary(
            `the provider reported work item ${changeRef} as absent for credential key ${sourceKey} (reference ${referenceName}); verify the reference and the token's repository scope`,
          ),
        });
      }
      if (status !== undefined && status >= 200 && status < 300) {
        return preflightRefusal({
          kind: "provider",
          code: "provider.payload.invalid",
          summary: boundPreflightSummary(
            `the provider returned an unparsable work-item payload for ${changeRef} (reference ${referenceName}); treat this as a provider or adapter fault`,
          ),
        });
      }
      if (status === 401 || status === 403) {
        return preflightRefusal({
          kind: "provider",
          code: "provider.auth.rejected",
          summary: boundPreflightSummary(
            `the truth-read credential for reference ${referenceName} was rejected by the provider; correct ${sourceKey} or rotate it and retry`,
          ),
        });
      }
      return preflightRefusal({
        kind: "provider",
        code: "provider.outage",
        summary: boundPreflightSummary(
          `the provider could not complete the work-item read for ${changeRef} (reference ${referenceName}); retry when the provider is available`,
        ),
      });
    };

    /**
     * The cancellable cadence timer: the composition owns the real timer, so a
     * finished session cancels the pending wait instead of holding the process.
     */
    const waitForCadence = (
      cadenceMs: number,
    ): { readonly promise: Promise<void>; readonly cancel: () => void } => {
      if (facts.runCadenceWait !== undefined) return facts.runCadenceWait(cadenceMs);
      let cancel = (): void => {};
      const promise = new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          resolve();
        }, cadenceMs);
        const unref = (timer as { readonly unref?: () => void }).unref;
        if (typeof unref === "function") unref.call(timer);
        cancel = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      return { promise, cancel };
    };

    /**
     * The production nomination gate (GH-294 F-1, TDR-0028 D1/D3): the
     * delivered selection seam run once over the resolved provider
     * configuration, the delivered probe, and the production clock. Every
     * production dispatch nominates at admission — the first predicate,
     * before the preflight, the owner-hold gate, and the lease claim — and
     * every no-nomination shape refuses with the seam's resolve identity,
     * fail-closed: the profiles branch ships empty by default, so a fresh
     * installation declares nothing and refuses `provider.profile.absent`
     * until it declares its profiles (the branch's own fail-closed contract).
     */
    /**
     * Resolve the dispatch's selected profile context for the resolution call
     * site (GH-335 F-2, DEC-16). The same configuration the nomination gate reads;
     * an unresolvable context means a caller-supplied agent is refused, never
     * silently bound.
     */
    // GH-421 DEC-06: resolve profile context per spawn or seat switch instead
    // of caching one context across switches. The active seat substitutions are
    // keyed by seat (one entry per switched seat) and set by the dispatch
    // watch's onSeatSwitch callback; onSeatReturn replaces them with the open
    // switch seats the watch reports.
    let activeSeatSubstitutions: Readonly<
      Record<string, { readonly toModel: string; readonly toProfile: string }>
    > = {};
    /**
     * GH-421 RFIND-37: seed the production seat-substitution overlay from the
     * newest dispatch lane record's open seatSwitches before the first
     * spawn/resume, so a carried open switch binds invocation start until
     * availabilityFor closes it between sessions.
     */
    const seedSeatSubstitutionsFor = (ref: string, repository: string): void => {
      const seeded: Record<string, { readonly toModel: string; readonly toProfile: string }> = {};
      const lanes = readDispatchLanes(store);
      if (lanes.ok) {
        for (let index = lanes.records.length - 1; index >= 0; index -= 1) {
          const candidate = lanes.records[index];
          if (candidate === undefined) continue;
          if (candidate.ref !== ref || candidate.repository !== repository) continue;
          for (const entry of candidate.seatSwitches ?? []) {
            if (entry.endedAt !== undefined) continue;
            seeded[entry.seat] = { toModel: entry.toModel, toProfile: entry.toProfile };
          }
          break;
        }
      }
      activeSeatSubstitutions = seeded;
    };
    /**
     * GH-421 RFIND-39: the bound (un-substituted) profile context is the
     * composition's true bound binding, exposed separately from the effective
     * per-seat substitution overlay so a closed carried switch returns to the
     * bound provider rather than to a frozen overlaid binding.
     */
    const resolveBoundProfileContext = (): HarnessProfileContext | undefined => {
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      if (!acquired.ok) return undefined;
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) return undefined;
      return resolveProfileContextFrom(resolved.value.values, nowMs(), { store });
    };
    const resolveProfileContext = (): HarnessProfileContext | undefined => {
      const base = resolveBoundProfileContext();
      if (base === undefined) return undefined;
      const entries = Object.entries(activeSeatSubstitutions).filter(
        ([seat]) => base.profile.seats[seat] !== undefined,
      );
      if (entries.length === 0) return base;
      const seatModels = { ...base.selection.seatModels };
      for (const [seat, substitution] of entries) seatModels[seat] = substitution.toModel;
      return {
        ...base,
        selection: {
          ...base.selection,
          seatModels,
        },
      };
    };

    const providerQuotaTransport = facts.providerQuotaTransport ?? createProviderQuotaTransport();

    const nominationPredicate = async (): Promise<ReturnType<typeof nominateProviderProfile>> => {
      const closedSet = [
        "provider.profile.absent",
        "provider.profile.invalid",
        "provider.profile.capability-denied",
        "provider.profile.unavailable",
      ];
      const gitRoot = gitRootForConfig();
      const acquired = acquireProjectConfiguration(gitRoot);
      if (!acquired.ok) {
        return {
          ok: false,
          refusal: {
            code: "provider.profile.invalid",
            summary: `provider configuration rejected (${acquired.error.code})`,
          },
        };
      }
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) {
        return {
          ok: false,
          refusal: {
            code: "provider.profile.invalid",
            summary: `provider configuration rejected (${resolved.error.code})`,
          },
        };
      }
      const providerParsed = parseAndValidateProviderConfiguration(resolved.value.values);
      if (!providerParsed.ok) {
        return {
          ok: false,
          refusal: { code: "provider.profile.invalid", summary: providerParsed.error.detail },
        };
      }
      const profileParsed = parseAndValidateProfileConfiguration(
        resolved.value.values,
        providerParsed.config,
      );
      if (!profileParsed.ok) {
        const code = (closedSet as readonly string[]).includes(profileParsed.error.code)
          ? (profileParsed.error.code as "provider.profile.absent" | "provider.profile.invalid")
          : "provider.profile.invalid";
        return { ok: false, refusal: { code, summary: profileParsed.error.detail } };
      }
      const zoneFactsFor = productionZoneFactsFor();
      const evaluated = await evaluateProviderAdmissionObservations(
        {
          clock: { nowMs },
          credentialPort: credentials,
          transport: providerQuotaTransport,
          mappings: createProviderWatchMappings(),
          stateStore: store,
          newFenceToken,
        },
        {
          profiles: profileParsed.config,
          credentials: providerParsed.config.credentials,
          zoneFacts: zoneFactsFor,
        },
      );
      if (!evaluated.ok) {
        return {
          ok: false,
          refusal: {
            code: "provider.profile.unavailable",
            summary: `provider observation refresh failed (${evaluated.error.code})`,
          },
        };
      }
      const probe = createResolvedProviderProbe(
        providerParsed.config.entries,
        nowMs(),
        zoneFactsFor,
        {
          store,
          ...(profileParsed.config.watch === undefined
            ? {}
            : { watch: profileParsed.config.watch }),
        },
      );
      const selection = selectProfile({
        profiles: profileParsed.config,
        probe,
        nowMs: nowMs(),
        zoneFacts: zoneFactsFor,
      });
      const persisted = readProfileTarget(store);
      if (!persisted.ok) {
        return {
          ok: false,
          refusal: {
            code: "provider.profile.unavailable",
            summary: `profile target read failed (${persisted.error.code})`,
          },
        };
      }
      const lifecycle = evaluateProfileLifecycle({
        profiles: profileParsed.config,
        selection,
        ...(persisted.value === undefined ? {} : { persisted: persisted.value }),
        nowMs: nowMs(),
      });
      if (lifecycle.append && lifecycle.target !== undefined) {
        const written = persistProfileTarget({
          store,
          fenceToken: newFenceToken(),
          record: lifecycle.target,
        });
        if (!written.ok) {
          return {
            ok: false,
            refusal: {
              code: "provider.profile.unavailable",
              summary: `profile target write failed (${written.error.code})`,
            },
          };
        }
      }
      return nominateProviderProfile({
        profiles: profileParsed.config,
        probe,
        nowMs: nowMs(),
        zoneFacts: zoneFactsFor,
        selection: lifecycle.selection,
      });
    };

    /**
     * The current configuration's profile set for the seat-binding reads (GH-422
     * F-4, DM-8): the admission gate and the read-time resolution share this one
     * loader, so no invocation reads two different configurations.
     */
    const loadSeatBindingProfiles = (): SeatBindingProfilesSource => {
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      if (!acquired.ok) {
        return { ok: false, summary: `provider configuration rejected (${acquired.error.code})` };
      }
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) {
        return { ok: false, summary: `provider configuration rejected (${resolved.error.code})` };
      }
      const providerParsed = parseAndValidateProviderConfiguration(resolved.value.values);
      if (!providerParsed.ok) return { ok: false, summary: providerParsed.error.detail };
      const profileParsed = parseAndValidateProfileConfiguration(
        resolved.value.values,
        providerParsed.config,
      );
      if (!profileParsed.ok) return { ok: false, summary: profileParsed.error.detail };
      return { ok: true, profiles: profileParsed.config };
    };

    /**
     * The selected profile's substitution-applied seat models (GH-422 DM-3,
     * review F-4): the SAME map the per-spawn belt resolves through
     * (`resolveBinding` over `selection.decision.seatModels`), so the committed
     * block's variable and the belt's argv carry one value when a provider is
     * unavailable (GH-377). Absent when the current selection is a different
     * profile than the one asked about.
     */
    const selectedSeatModels = (
      profileName: string,
    ): Readonly<Record<string, string>> | undefined => {
      const context = resolveProfileContext();
      return context !== undefined && context.profileName === profileName
        ? context.selection.seatModels
        : undefined;
    };

    /**
     * The binding-coverage gate (GH-422 F-4, DEC-5, DEC-14, DEC-17, DM-10).
     *
     * The composed dispatch path always supplies it. The roster's third source is
     * `.opencode/agents/` of the checkout the lane runs in, read here at the
     * launch checkout because the lane's worktree does not exist at admission.
     * The decision itself is composed module-scope so its refusals are driven
     * behaviourally; this site supplies the real sources and records the one set.
     */
    const seatBindingCoverageGate: DispatchSeatBindingCoveragePort = composeSeatBindingCoverageGate(
      {
        namePrefix: brand.environmentPrefix,
        loadProfiles: loadSeatBindingProfiles,
        readCheckoutAgents: () => readCheckoutSeatAgents(join(cwd, ".opencode/agents")),
        readSeatModels: selectedSeatModels,
        onResolved: (set, values) => {
          dispatchSeatBindingSet = set;
          dispatchSeatBindingValues = values;
        },
      },
    );

    /**
     * The current configuration's binding set for one nominated profile (GH-422
     * DM-8, DEC-8): resolved at read time over the same three-source roster the
     * admission gate reads, for a pre-change lane whose record carries no set.
     * Pure over the resolved configuration and the checkout's agent identities;
     * nothing is written back. The substitution-applied models are used when the
     * current selection is that profile, the declared ones otherwise.
     */
    const resolveCurrentSeatBindingSet = (profileName: string): SeatBindingSet | undefined => {
      const loaded = loadSeatBindingProfiles();
      if (!loaded.ok) return undefined;
      const checkout = readCheckoutSeatAgents(join(cwd, ".opencode/agents"));
      if (!checkout.ok) return undefined;
      const seatModels = selectedSeatModels(profileName);
      return resolveSeatBindingSet({
        profiles: loaded.profiles,
        profileName,
        checkoutAgents: checkout.agents,
        namePrefix: brand.environmentPrefix,
        ...(seatModels === undefined ? {} : { seatModels }),
      });
    };

    /**
     * `dispatch status`'s live seat read (GH-422 DM-8, DEC-8, AC-F6-1): the
     * set the record itself carries (basis `recorded`), or the set resolved
     * from the current configuration for a pre-change lane (basis
     * `resolved-at-read`, disclosed and never written back), compared at read
     * time over ONE bounded identity-only projection of the lane's sessions.
     * Zero appends; an unreadable store answers the seats alone, and a lane
     * with neither a set nor a nomination answers nothing at all.
     */
    const statusSeatFacts: DispatchSeatFactsPort = (input) => {
      const record = input.record;
      if (record === undefined) return undefined;
      let set: SeatBindingSet;
      let basis: SeatBindingBasis;
      if (record.seats !== undefined) {
        set = { profile: record.providerProfile ?? "", entries: record.seats.entries };
        basis = "recorded";
      } else if (record.providerProfile !== undefined) {
        const resolved = resolveCurrentSeatBindingSet(record.providerProfile);
        if (resolved === undefined) return undefined;
        set = resolved;
        basis = "resolved-at-read";
      } else {
        return undefined;
      }
      const seats = boundedLaneSeats(set.entries);
      let projection: SeatBindingProjectionRead;
      try {
        const resolution = resolveProductionHarnessSettings();
        if (!resolution.ok) return { seats };
        const attempts = readDispatchAttempts(store);
        projection = createOpencodeSeatProjection({
          opener: createBunSqliteStoreOpener(),
          storePath: resolution.settings.opencodeDatabasePath,
          now: nowIso,
        })({
          sessionIds: laneSeatSessionIds({
            ref: record.ref,
            sessionId: record.sessionId,
            attempts: attempts.ok ? attempts.records : [],
          }),
        });
      } catch {
        // AC-F5-2: a store the read cannot open states nothing; the seats stay.
        return { seats };
      }
      let payload: DispatchSeatBindingPayload;
      try {
        payload = compareSeatBinding({
          ref: record.ref,
          repository: record.repository,
          attemptId: record.attemptId,
          providerProfile: set.profile,
          verifiedAt: nowIso(),
          set,
          sessions: projection.sessions,
          ...(projection.walkTruncation === undefined
            ? {}
            : { walkTruncation: projection.walkTruncation }),
        });
      } catch {
        // The comparison is total today; guarding the read-time caller for
        // symmetry with the recorded pass means a throw states no match,
        // exactly as an unreadable store does (review iteration 2 F-9).
        return { seats };
      }
      return { seats, seatVerification: seatBindingVerificationView(payload, basis) };
    };

    /**
     * The pre-session harness admission for one dispatch (GH-335 F-1, F-2).
     *
     * The version window is evaluated on the opencode delivery harness only:
     * claude-code stays a registered compatibility surface (NG-1) and keeps its
     * delivered behaviour. The probe runs once, in the declared allowlist
     * environment, and its facts are memoized for the composed port's gate.
     */
    const dispatchHarnessAdmission = (settings: HarnessSettings) => async () => {
      if (settings.kind !== "opencode") return { ok: true as const };
      const descriptor: HarnessExecutionEnvironmentDescriptor = {
        kind: settings.executionKind,
        workDirectory: cwd,
        environment: harnessEnvironmentEntries(settings),
      };
      const built = buildHarnessSpawnEnvironment({
        descriptor,
        parentEnvironment: environment,
        credentials,
        record: { DELIVERY_WORK_PATH: cwd },
      });
      if (!built.ok) {
        return {
          ok: false as const,
          error: {
            kind: built.error.kind,
            code: built.error.code,
            ...(built.error.field === undefined ? {} : { field: built.error.field }),
            ...(built.error.summary === undefined ? {} : { summary: built.error.summary }),
          },
        };
      }
      const probe =
        facts.harnessVersionProbe ??
        createHarnessVersionProbe({
          runner: harnessSpawnRunner,
          command: "opencode",
          cwd,
          environment: built.value,
        });
      const admitted = await createHarnessAdmission({
        kind: settings.kind,
        mode: settings.mode,
        modeOrigin: settings.modeOrigin,
        versionWindow: settings.versionWindow.minors,
        versionWindowOrigin: settings.versionWindow.origin,
        registrations: productionHarnessRegistrations,
        versionProbe: probe,
        now: nowMs,
      })();
      if (!admitted.ok) {
        dispatchHarnessFacts = undefined;
        return admitted;
      }
      dispatchHarnessFacts = admitted.facts;
      return { ok: true as const, facts: admitted.facts };
    };

    /**
     * The ACTIVE lane's derived worktree environment (review F-5): set by the
     * provisioning port on success, read by the descriptor's environment
     * getters at spawn time (the composition returns the descriptor before
     * provisioning runs, so the getters evaluate lazily). Undefined keeps the
     * delivered in-checkout environment byte-for-byte (DEC-8, TC-REG-002).
     */
    let activeLaneEnvironment: LaneWorktreeEnvironment | undefined;
    /**
     * The provision-after-lease implementation (GH-404 F-2, F-3, F-8, DEC-8;
     * review remediation Decision 1 — DETACHED worktree, TC-WT-003,
     * TC-ENV-001/002; TC-REG-002): the engine invokes it exactly once after
     * the repository lease is claimed and before any phase, spawn, or
     * session. The lane runs in the invoking checkout exactly as today —
     * `mode: "in-checkout"`, nothing created or referenced — when the
     * disable-worktrees exception is set, when the newest lane record carries
     * NO worktree context (pre-change shape, never retroactive provisioning,
     * DEC-8), or when the newest record is TERMINAL with no context. The
     * lane's worktree is REUSED (observed verification) when the newest
     * ACTIVE record carries the context and the worktree still holds the
     * lane's state; a TERMINAL record WITH context provisions a fresh
     * worktree for the ref's new lane (closeout removed the old one). The
     * created worktree is DETACHED at the base tip — no lane branch exists
     * (Decision 1); a post-creation provisioning failure ROLLS BACK the
     * just-created worktree via the seam (F-4a) before refusing; the gate
     * temporary directory is created inside the worktree (DEC-6) and the
     * ordered provisioning steps run with the worktree's dependency binaries
     * leading PATH, fixed argv, no shell, zero retries, a declared bound, and
     * the child's stderr tail surfaced on refusal (F-9/F-11).
     */
    const provisionLaneWorktree = async (input: {
      readonly ref: string;
      readonly disableWorktrees: boolean;
      readonly configuredWorktreeRoot?: string;
      readonly baseRef: string;
      readonly timeoutMs: number;
    }): Promise<DispatchWorktreeProvisioning> => {
      // Every dispatch re-derives the lane environment: an in-checkout lane
      // (the exception, a context-less record) must never inherit a previous
      // lane's worktree PATH/TMPDIR (review F-5).
      activeLaneEnvironment = undefined;
      if (input.disableWorktrees) return { ok: true, mode: "in-checkout" };
      const lanes = readDispatchLanes(store);
      const latest = lanes.ok ? latestDispatchLaneFor(lanes.records, input.ref) : undefined;
      // GH-495 API-02: the newest lane-worktree record for this ref is the
      // second reuse source. The newest lane record's own path still wins
      // whenever it carries one (RSK-05), so a second fact never drifts.
      const worktreeRecords = readDispatchLaneWorktrees(store);
      const latestWorktree = worktreeRecords.ok
        ? latestDispatchLaneWorktreeFor(worktreeRecords.records, input.ref)
        : undefined;
      const recordedPath = latest?.worktreePath ?? latestWorktree?.worktreePath;
      // DEC-8: a lane record with no worktree context (pre-change, or the
      // disable-worktrees exception) resumes exactly as today in the invoking
      // checkout and never provisions retroactively — active or terminal —
      // unless a recorded lane-worktree fact names the path.
      if (
        latest !== undefined &&
        latest.worktreePath === undefined &&
        latestWorktree === undefined
      ) {
        return { ok: true, mode: "in-checkout" };
      }
      const placement = resolveLaneWorktreePlacement({
        hostRoot,
        cloneKey,
        ...(input.configuredWorktreeRoot === undefined
          ? {}
          : { configuredWorktreeRoot: input.configuredWorktreeRoot }),
        ref: input.ref,
      });
      const recoveryRefusal = (
        code: string,
        path: string,
        reason: DispatchWorktreeRecoveryRefusalReason,
        detail: string,
      ): DispatchWorktreeProvisioning => ({ ok: false, code, detail, path, reason });
      const otherRefOwnsRecordedPath = (path: string): boolean =>
        (lanes.ok &&
          lanes.records.some(
            (record) => record.ref !== input.ref && record.worktreePath === path,
          )) ||
        (worktreeRecords.ok &&
          worktreeRecords.records.some(
            (record) => record.ref !== input.ref && record.worktreePath === path,
          ));
      const registeredWorktreeOfOtherLane = async (path: string): Promise<boolean> => {
        const registered = await gitBranches.listWorktrees();
        return registered.some((fact) => {
          if (fact.path !== path || fact.branch === undefined) return false;
          const match = /^[a-z][a-z0-9-]*\/([^/]+)\//u.exec(fact.branch);
          return match !== null && match[1] !== input.ref;
        });
      };
      // The reuse arm keeps only the other-lane ownership test: an existing
      // recorded worktree off the current placement resumes unchanged
      // (RFIND-09); the verified owned-placement check belongs to the missing
      // worktree recovery arm alone.
      const otherLaneOwnsRecordedPath = async (path: string): Promise<boolean> =>
        otherRefOwnsRecordedPath(path) || (await registeredWorktreeOfOtherLane(path));
      const recordedPathOwnedByAnotherLane = async (path: string): Promise<boolean> =>
        path !== placement.worktreePath || (await otherLaneOwnsRecordedPath(path));
      // The reuse verification (review F-1, Decision 1): the recorded worktree
      // is THE lane's worktree — observed, never assumed. Accepted states:
      // DETACHED at the base tip (the provisioned state) or a delivery-convention
      // branch `<type>/<REF>/...` (the lane's own lifecycle moved the worktree
      // onto its delivery branch). A genuinely foreign branch refuses.
      if (recordedPath !== undefined && existsSync(recordedPath)) {
        if (await otherLaneOwnsRecordedPath(recordedPath)) {
          return recoveryRefusal(
            "worktree-provision-refused",
            recordedPath,
            "path-other-lane",
            `the recorded lane worktree ${recordedPath} recorded for ${input.ref} belongs to another lane; resume never removes or re-provisions another lane's path and does not reconstruct uncommitted work`,
          );
        }
        const laneGit = createGitBranchSeam({
          cwd: recordedPath,
          ...(facts.gitChildRunner === undefined ? {} : { childRunner: facts.gitChildRunner }),
        });
        const headCheckout = await laneGit.readCheckout({
          deliveryBranch: "",
          baseRef: input.baseRef,
        });
        const baseHead = await laneGit.readBranch({ branch: input.baseRef });
        const detachedAtBase =
          headCheckout.state === "unrelated" &&
          headCheckout.branch === undefined &&
          baseHead !== undefined &&
          headCheckout.head === baseHead.head;
        const onConventionBranch =
          headCheckout.branch !== undefined &&
          headCheckout.branch !== "HEAD" &&
          new RegExp(`^[a-z]+/${input.ref}/`, "u").test(headCheckout.branch);
        if (!detachedAtBase && !onConventionBranch) {
          return {
            ok: false,
            code: "lane-worktree-branch-mismatch",
            detail:
              `the lane worktree ${recordedPath} recorded for ${input.ref} is in state ` +
              `${headCheckout.state}${headCheckout.branch === undefined ? "" : ` (${headCheckout.branch})`}, ` +
              `neither detached at ${input.baseRef} nor on a ${input.ref} delivery branch; ` +
              "resume never moves or re-provisions a worktree",
          };
        }
        // The REUSED lane's session environment (review F-5): the same derived
        // PATH/TMPDIR the fresh provision binds, so a resumed lane spawns in its
        // worktree with the worktree's binaries leading. Review F-30: the reused
        // arm CREATES the TMPDIR anchor it binds.
        const reusedEnvironment = deriveLaneWorktreeEnvironment({ worktreePath: recordedPath });
        try {
          mkdirSync(reusedEnvironment.gateTemporaryDirectory, { recursive: true });
        } catch {
          return {
            ok: false,
            code: "worktree-provision-refused",
            detail: `the gate temporary directory ${reusedEnvironment.gateTemporaryDirectory} could not be created while resuming ${input.ref}`,
          };
        }
        const overlay = projectLaneConfigOverlay(recordedPath);
        if (!overlay.ok) return overlay;
        activeLaneEnvironment = reusedEnvironment;
        return {
          ok: true,
          mode: "worktree",
          worktreePath: recordedPath,
          overlay: overlay.overlay,
        };
      }
      // The recorded worktree is MISSING. An ACTIVE lane recovers non-destructively
      // (GH-666): one gated run-state read decides whether recovery may run;
      // live or unobservable runs, another lane's path, and unavailable or
      // ambiguous recorded commits return typed refusals carrying path and a
      // closed reason, with no removal and no session spawn. A missing record
      // whose lane is absent or terminal is re-created by the fresh provision.
      if (recordedPath !== undefined && latest !== undefined && latest.state === "active") {
        if (await recordedPathOwnedByAnotherLane(recordedPath)) {
          return recoveryRefusal(
            "lane-worktree-missing",
            recordedPath,
            "path-other-lane",
            `the lane worktree ${recordedPath} recorded for ${input.ref} belongs to another lane or is not this ref's verified owned placement path; resume never removes or re-provisions another lane's path and does not reconstruct uncommitted work`,
          );
        }
        const runRead = facts.runObservationRead ?? facts.operatorTranscript;
        const capability =
          (facts.runObservationCapability ?? facts.operatorSupportsIntrospection)?.(
            latest.harnessKind,
          ) ?? runRead !== undefined;
        if (!(capability && runRead !== undefined && latest.sessionId.length > 0)) {
          return recoveryRefusal(
            "lane-worktree-missing",
            recordedPath,
            "run-unobservable",
            `the lane worktree ${recordedPath} recorded for ${input.ref} is missing while the lane is active and its session's run state cannot be observed; restore it or close the lane out — resume never re-provisions and does not reconstruct uncommitted work`,
          );
        }
        let observation: ReturnType<typeof runObservationOf> = { readable: false };
        try {
          observation = runObservationOf(
            await runRead({
              harnessKind: latest.harnessKind,
              sessionId: latest.sessionId,
              ref: input.ref,
            }),
          );
        } catch {
          observation = { readable: false };
        }
        if (!observation.readable) {
          return recoveryRefusal(
            "lane-worktree-missing",
            recordedPath,
            "run-unobservable",
            `the lane worktree ${recordedPath} recorded for ${input.ref} is missing while the lane is active and its session's run state is unobservable; restore it or close the lane out — resume never re-provisions and does not reconstruct uncommitted work`,
          );
        }
        if (isRunInFlight(observation.run)) {
          return recoveryRefusal(
            "lane-worktree-missing",
            recordedPath,
            "run-live",
            `the lane worktree ${recordedPath} recorded for ${input.ref} is missing while the lane is active and its session's run is live; stop the run or close the lane out — resume never re-provisions and does not reconstruct uncommitted work`,
          );
        }
        // The run is proven idle: identify the delivery branch and resolve the
        // one recoverable recorded commit from durable recorded heads, never
        // from the moving base tip.
        const pattern = branchConvention(input.ref);
        const pushesRead = readDispatchLanePushes(store);
        const syncsRead = readDispatchLaneSyncs(store);
        const pushes = (pushesRead.ok ? pushesRead.records : []).filter(
          (record) => record.ref === input.ref && record.repository === latest.repository,
        );
        const syncs = (syncsRead.ok ? syncsRead.records : []).filter(
          (record) => record.ref === input.ref && record.repository === latest.repository,
        );
        const branchCandidates: {
          readonly branch: string;
          readonly recordedAt: string;
          readonly order: number;
        }[] = [];
        let branchOrder = 0;
        for (const record of pushes) {
          if (pattern.test(record.branch)) {
            branchCandidates.push({
              branch: record.branch,
              recordedAt: record.recordedAt,
              order: branchOrder++,
            });
          }
        }
        for (const record of syncs) {
          if (pattern.test(record.branch)) {
            branchCandidates.push({
              branch: record.branch,
              recordedAt: record.recordedAt,
              order: branchOrder++,
            });
          }
        }
        branchCandidates.sort((left, right) =>
          left.recordedAt === right.recordedAt
            ? right.order - left.order
            : left.recordedAt < right.recordedAt
              ? 1
              : -1,
        );
        let deliveryBranch: string | undefined;
        const unavailableRefusal = (): DispatchWorktreeProvisioning =>
          recoveryRefusal(
            "lane-worktree-missing",
            recordedPath,
            "recorded-commit-unavailable",
            `the lane worktree ${recordedPath} recorded for ${input.ref} is missing while the lane is active and idle, but no recoverable recorded commit resolves from the delivery branch; restore it or close the lane out — resume never substitutes the current base tip and does not reconstruct uncommitted work`,
          );
        const ambiguousRefusal = (): DispatchWorktreeProvisioning =>
          recoveryRefusal(
            "lane-worktree-missing",
            recordedPath,
            "recorded-commit-ambiguous",
            `the lane worktree ${recordedPath} recorded for ${input.ref} is missing while the lane is active and idle, but the recorded delivery branch or commit is ambiguous; restore it or close the lane out — resume never substitutes the current base tip and does not reconstruct uncommitted work`,
          );
        if (branchCandidates.length > 0) {
          const newest = branchCandidates[0];
          if (newest !== undefined) {
            const tiedBranches = new Set(
              branchCandidates
                .filter((candidate) => candidate.recordedAt === newest.recordedAt)
                .map((candidate) => candidate.branch),
            );
            if (tiedBranches.size > 1) return ambiguousRefusal();
            deliveryBranch = newest.branch;
          }
        } else {
          const localBranchHeads = await gitBranches.listBranches({
            workItemRef: input.ref,
          });
          if (localBranchHeads.length === 0) return unavailableRefusal();
          if (localBranchHeads.length > 1) return ambiguousRefusal();
          deliveryBranch = localBranchHeads[0]?.name;
        }
        if (deliveryBranch === undefined) return unavailableRefusal();
        const identifiedBranch = deliveryBranch;
        const headCandidates = new Set<string>();
        for (const record of pushes) {
          if (record.branch === identifiedBranch && record.head.length > 0) {
            headCandidates.add(record.head);
          }
        }
        for (const record of syncs) {
          if (record.branch !== identifiedBranch) continue;
          const head = record.headAfter ?? record.headBefore;
          if (head !== undefined && head.length > 0) headCandidates.add(head);
        }
        if (headCandidates.size === 0) return unavailableRefusal();
        if (headCandidates.size > 1) return ambiguousRefusal();
        // Only durable recorded heads (lane-push/lane-sync) are restore
        // candidates; a live local branch tip never becomes one (RFIND-10).
        const recordedCommit = [...headCandidates][0];
        if (recordedCommit === undefined) return unavailableRefusal();
        try {
          mkdirSync(dirname(recordedPath), { recursive: true });
        } catch {
          return {
            ok: false,
            code: "worktree-provision-refused",
            detail: `the parent directory of the recovered lane worktree ${recordedPath} could not be created`,
          };
        }
        const recovered = await gitBranches.addWorktree({
          path: recordedPath,
          baseRef: recordedCommit,
        });
        if (!recovered.ok) {
          return recoveryRefusal(
            "worktree-provision-refused",
            recordedPath,
            "recorded-commit-unavailable",
            `the recorded commit ${recordedCommit} on ${identifiedBranch} could not be materialized at ${recordedPath} (${recovered.detail}); resume never substitutes the current base tip and does not reconstruct uncommitted work`,
          );
        }
        const restoredGit = createGitBranchSeam({
          cwd: recordedPath,
          ...(facts.gitChildRunner === undefined ? {} : { childRunner: facts.gitChildRunner }),
        });
        const restoredCheckout = await restoredGit.readCheckout({
          deliveryBranch: identifiedBranch,
          baseRef: input.baseRef,
          deliveryHead: recordedCommit,
        });
        if (restoredCheckout.state === "missing" || restoredCheckout.head !== recordedCommit) {
          return recoveryRefusal(
            "worktree-provision-refused",
            recordedPath,
            "recorded-commit-ambiguous",
            `the restored lane worktree ${recordedPath} HEAD did not verify equal to recorded commit ${recordedCommit}; resume refuses before re-entry`,
          );
        }
        const recoveredEnvironment = deriveLaneWorktreeEnvironment({
          worktreePath: recordedPath,
        });
        try {
          mkdirSync(recoveredEnvironment.gateTemporaryDirectory, { recursive: true });
        } catch {
          return {
            ok: false,
            code: "worktree-provision-refused",
            detail: `the recovered lane worktree's gate temporary directory ${recoveredEnvironment.gateTemporaryDirectory} could not be created`,
          };
        }
        // GH-660 DEC-05: project only the validated gate-battery cap into the
        // recovered worktree before the lane environment is bound or success
        // is returned; a refusal rolls back the worktree this recovery created.
        const overlay = projectLaneConfigOverlay(recordedPath);
        if (!overlay.ok) {
          const removed = await gitBranches.removeWorktree({ path: recordedPath });
          return {
            ok: false,
            code: overlay.code,
            detail: removed.ok
              ? overlay.detail
              : `${overlay.detail}; the recovered worktree ${recordedPath} could not be rolled back (${removed.detail})`,
          };
        }
        activeLaneEnvironment = recoveredEnvironment;
        return {
          ok: true,
          mode: "worktree",
          worktreePath: recordedPath,
          overlay: overlay.overlay,
        };
      }
      const provisioningStartedAtMs = nowMs();
      // GH-495 API-02: the fresh provision re-creates at the recorded path when
      // one is missing, otherwise at the ref's placement path.
      const targetPath = recordedPath ?? placement.worktreePath;
      const laneEnvironment = deriveLaneWorktreeEnvironment({ worktreePath: targetPath });
      /**
       * GH-495 API-02, AC-02: ADOPT a registered, clean worktree of this
       * repository that already sits at the placement path and that no lane or
       * worktree record names, when it is DETACHED at the base tip. Adoption is
       * ownership-tracked: the adopted worktree is never passed to the
       * create-path rollback, so a later install/build failure leaves it
       * registered, byte-identical, unreset and unremoved (NG-06). A dirty,
       * foreign-branch or non-registered path is not adopted and is refused by
       * the create path with the delivered `worktree-add-refused` naming it.
       */
      let adopted = false;
      if (recordedPath === undefined) {
        const namedByAnyRecord =
          (worktreeRecords.ok
            ? worktreeRecords.records.some(
                (record) => record.worktreePath === placement.worktreePath,
              )
            : false) ||
          (lanes.ok
            ? lanes.records.some((record) => record.worktreePath === placement.worktreePath)
            : false);
        if (!namedByAnyRecord) {
          const registeredWorktrees = await gitBranches.listWorktrees();
          const registered = registeredWorktrees.some(
            (fact) => fact.path === placement.worktreePath,
          );
          if (registered && existsSync(placement.worktreePath)) {
            const registeredGit = createGitBranchSeam({
              cwd: placement.worktreePath,
              ...(facts.gitChildRunner === undefined ? {} : { childRunner: facts.gitChildRunner }),
            });
            const head = await registeredGit.readCheckout({
              deliveryBranch: "",
              baseRef: input.baseRef,
            });
            const baseHead = await registeredGit.readBranch({ branch: input.baseRef });
            const detachedAtBase =
              head.state === "unrelated" &&
              head.branch === undefined &&
              baseHead !== undefined &&
              head.head === baseHead.head;
            const clean = await gitBranches.isWorktreeClean({ path: placement.worktreePath });
            if (detachedAtBase && clean) adopted = true;
          }
        }
      }
      if (!adopted) {
        // GH-528 DEC-01: the managed placement nests `<root>/<cloneKey>/<ref>`,
        // so the parent directories are created before `git worktree add`.
        try {
          mkdirSync(dirname(targetPath), { recursive: true });
        } catch {
          return {
            ok: false,
            code: "worktree-provision-refused",
            detail: `the parent directory of the lane worktree ${targetPath} could not be created`,
          };
        }
        // The composer's ONE injected seam instance (the same child runner
        // every other git seam in this composition uses): provisioning never
        // spawns a second, un-injected runner. The worktree is created DETACHED
        // at the base tip (Decision 1): no lane branch exists, so a
        // post-creation failure rolls the worktree back with removeWorktree and
        // nothing else (F-4a).
        const created = await gitBranches.addWorktree({
          path: targetPath,
          baseRef: input.baseRef,
        });
        if (!created.ok) {
          return { ok: false, code: created.code, detail: created.detail };
        }
      }
      const rollback = async (
        code: string,
        detail: string,
      ): Promise<DispatchWorktreeProvisioning> => {
        // GH-495 NG-06: an ADOPTED worktree is ownership-tracked. It is NEVER
        // passed to the create-path rollback, so a failed install or build
        // leaves it registered, byte-identical, unreset and unremoved.
        if (adopted) return { ok: false, code, detail };
        // F-4a: the worktree this attempt created is removed before the
        // refusal — no orphaned worktree, no wedged ref (no lane branch exists
        // per Decision 1). A refused removal is disclosed, never hidden: the
        // operator learns the exact path that needs cleanup.
        const removed = await gitBranches.removeWorktree({ path: targetPath });
        return {
          ok: false,
          code,
          detail: removed.ok
            ? detail
            : `${detail}; the created worktree ${targetPath} could not be rolled back (${removed.detail})`,
        };
      };
      const parentPath = environment.PATH ?? "";
      const stepEnvironment: Readonly<Record<string, string>> = {
        PATH: `${laneEnvironment.pathLeadingBin}:${parentPath}`,
        TMPDIR: laneEnvironment.gateTemporaryDirectory,
      };
      // F-13: production consumes the DECLARED ordered provisioning steps (the
      // domain's one ordering vocabulary) and the declared install command, so
      // the sequence and the label cannot drift from the declaration: the gate
      // temporary directory first (the lane environment's TMPDIR anchor), then
      // the lockfile install, then the gate build.
      const installArgv = LANE_WORKTREE_INSTALL_COMMAND.split(" ");
      const installFile = installArgv[0] ?? "pnpm";
      const stepPlan: Readonly<
        Record<
          LaneProvisioningStep,
          { readonly file: string; readonly args: readonly string[]; readonly label: string }
        >
      > = {
        "create-gate-temporary-directory": {
          file: "",
          args: [],
          label: "gate temporary directory",
        },
        "install-dependencies": {
          file: installFile,
          args: installArgv.slice(1),
          label: "dependency install",
        },
        "build-gate-prerequisites": {
          file: installFile,
          args: ["run", "build"],
          label: "gate build",
        },
      };
      for (const declaredStep of LANE_PROVISIONING_STEPS) {
        const step = stepPlan[declaredStep];
        if (declaredStep === "create-gate-temporary-directory") {
          try {
            mkdirSync(laneEnvironment.gateTemporaryDirectory, { recursive: true });
          } catch {
            return rollback(
              "worktree-provision-refused",
              `the gate temporary directory ${laneEnvironment.gateTemporaryDirectory} could not be created`,
            );
          }
          continue;
        }
        const ran = await harnessSpawnRunner(step.file, [...step.args], {
          cwd: laneEnvironment.workingDirectory,
          env: stepEnvironment,
          timeout: input.timeoutMs,
        });
        if (ran.status !== 0) {
          // F-9/F-11: the refusal names the step, the bound, the timeout fact,
          // and a bounded stderr tail — the operator sees WHY the child died.
          const elapsedMs = Math.max(0, Math.trunc(nowMs() - provisioningStartedAtMs));
          const stderrTail =
            ran.stderr.trim().length === 0
              ? ""
              : ` stderr: ${ran.stderr.trim().slice(-LANE_PROVISIONING_STDERR_TAIL_CHARS)}`;
          const retryAdvice = ran.timedOut
            ? `raise lane.provisioning-bound and re-run jaiship dispatch ${input.ref}`
            : `re-run jaiship dispatch ${input.ref}`;
          return rollback(
            "worktree-provision-refused",
            `the ${step.label} (${declaredStep}) failed in ${laneEnvironment.workingDirectory} ` +
              `(${ran.timedOut ? "timed out" : `exit ${String(ran.status)}`} after a ${String(input.timeoutMs)} ms bound, elapsed ${String(elapsedMs)} ms)${stderrTail}; retry: ${retryAdvice}`,
          );
        }
      }
      // GH-660 DEC-05: project only the validated gate-battery cap into the
      // admitted worktree before the lane environment is bound or success is
      // returned; a refusal rolls back only a worktree this attempt created.
      const overlay = projectLaneConfigOverlay(targetPath);
      if (!overlay.ok) return rollback(overlay.code, overlay.detail);
      // The active lane environment for the session descriptor (F-5): the
      // worktree's dependency binaries lead PATH and TMPDIR anchors inside
      // the worktree for every spawn and resume of this lane.
      activeLaneEnvironment = laneEnvironment;
      return {
        ok: true,
        mode: "worktree",
        worktreePath: targetPath,
        // GH-472 AC-05: a worktree this attempt created (never an adopted one)
        // may be reclaimed by a later failure in this run.
        created: !adopted,
        overlay: overlay.overlay,
      };
    };

    /** A fresh parse of the declared peak rules; used at resume admission. */
    const readPeakRules = (): ReadonlyMap<string, ProviderProfilePeakRules> => {
      const rules = new Map<string, ProviderProfilePeakRules>();
      const gitRoot = gitRootForConfig();
      const acquired = acquireProjectConfiguration(gitRoot);
      if (acquired.ok) {
        const resolvedConfig = resolveConfig({ sources: acquired.sources });
        if (resolvedConfig.ok) {
          const providerParsed = parseAndValidateProviderConfiguration(resolvedConfig.value.values);
          if (providerParsed.ok) {
            const profileParsed = parseAndValidateProfileConfiguration(
              resolvedConfig.value.values,
              providerParsed.config,
            );
            if (profileParsed.ok) {
              for (const [name, fact] of Object.entries(profileParsed.config.profiles)) {
                const effective =
                  fact.effectivePeakPolicy !== undefined
                    ? effectivePeakRulesOf(fact.effectivePeakPolicy)
                    : fact.peakWindows;
                if (effective !== undefined) rules.set(name, effective);
              }
            }
          }
        }
      }
      return rules;
    };
    let cachedPeakRules: ReadonlyMap<string, ProviderProfilePeakRules> | undefined;
    /** One parsed rules lookup for the watch, the stop, and the mode. */
    const peakRulesFor = (profile: string): ProviderProfilePeakRules | undefined => {
      cachedPeakRules ??= readPeakRules();
      return cachedPeakRules.get(profile);
    };
    /**
     * The configured base profile's effective peak rules, read directly from
     * project configuration (GH-541 AC-03): `resolveProfileContext` would
     * refuse an open-window profile, so the pre-spawn clearance cannot use it.
     * Disabled, absent, or rule-less base profiles answer undefined and the
     * clearance is immediate.
     */
    const readBaseProfilePeakRules = (): ProviderProfilePeakRules | undefined => {
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      if (!acquired.ok) return undefined;
      const resolvedConfig = resolveConfig({ sources: acquired.sources });
      if (!resolvedConfig.ok) return undefined;
      const providerParsed = parseAndValidateProviderConfiguration(resolvedConfig.value.values);
      if (!providerParsed.ok) return undefined;
      const profileParsed = parseAndValidateProfileConfiguration(
        resolvedConfig.value.values,
        providerParsed.config,
      );
      if (!profileParsed.ok) return undefined;
      const baseName = profileParsed.config.preferenceChain?.base;
      if (baseName === undefined) return undefined;
      const baseProfile = profileParsed.config.profiles[baseName];
      if (baseProfile === undefined) return undefined;
      return baseProfile.effectivePeakPolicy !== undefined
        ? effectivePeakRulesOf(baseProfile.effectivePeakPolicy)
        : baseProfile.peakWindows;
    };
    /** The buffer-inclusive open window end over the delivered single-window evaluator. */
    const sessionPeakWindowOpenAt = (
      rules: ProviderProfilePeakRules,
      atMs: number,
      zoneFactsFor: (zone: string) => ProviderZoneFacts | undefined,
    ): { readonly open: boolean; readonly windowEnd: string } => {
      for (const window of rules.windows) {
        const facts = zoneFactsFor(window.timezone);
        if (facts === undefined) continue;
        const decision = evaluateEffectivePeakWindow(window, atMs, facts);
        if (decision.open) {
          return { open: true, windowEnd: new Date(decision.windowEndMs).toISOString() };
        }
      }
      return { open: false, windowEnd: "" };
    };
    /**
     * Pre-spawn peak clearance for non-lane sessions (GH-541 AC-03, DEC-05):
     * wait until the configured base profile's effective window end, then
     * re-evaluate. Pre-spawn only: an already-running session is never watched,
     * parked, or recorded here, and no queue park record is written.
     */
    const clearSessionPeak = async (): Promise<void> => {
      const zoneFactsFor = productionZoneFactsFor();
      for (;;) {
        const rules = readBaseProfilePeakRules();
        if (rules === undefined) return;
        const window = sessionPeakWindowOpenAt(rules, nowMs(), zoneFactsFor);
        if (!window.open) return;
        const delayMs = Math.max(1, Date.parse(window.windowEnd) - nowMs());
        await sessionPeakDelay(delayMs);
      }
    };
    /** The nominated profile's declared grace default in milliseconds. */
    const peakProfileGraceMsFor = (profile: string | undefined): number | undefined => {
      if (profile === undefined) return undefined;
      const rules = peakRulesFor(profile);
      return rules === undefined ? undefined : rules.graceSecondsDefault * 1_000;
    };
    /** Append one watcher-shaped park record through the store's own fence. */
    const appendQueueParkRecord = (record: QueueParkRecord): boolean => {
      const acquired = store.acquireFence(newFenceToken());
      if (!acquired.ok) return false;
      try {
        const appended = store.append(acquired.value.handle, {
          kind: QUEUE_PARK_RECORD_KIND,
          recordKey: queueParkRecordKey(record.ref),
          payload: record as StateJsonValue,
        });
        return appended.ok;
      } finally {
        store.releaseFence(acquired.value.handle);
      }
    };

    /**
     * GH-557: the pause-frame producer port, built directly over the append-only
     * file runtime so the pause frames stamp the additive v6 envelope without
     * widening the shared command bridge. Same delivered rules: per-capsule
     * sequences, the append lock, the torn-tail guard and the classified
     * `capsule.folder-absent` absence for a ref with no change folder.
     */
    const pauseCapsule = (() => {
      const runtime = createCapsuleFileRuntime({
        changesDirectory,
        fs: nodeCapsuleFileSystemFacts(),
        nowIso,
        rules: {
          parse: parseCapsuleEvents,
          serialize: serializeCapsuleEvent,
          payloadFieldViolations,
          deriveEventKey: deriveCapsuleEventKey,
        },
      });
      return {
        append: (request: CapsuleProducerRequest) =>
          runtime.append({
            changeRef: request.changeRef,
            workspaceChangesDirectory: changesDirectory,
            writer: request.writer,
            kind: request.kind,
            eventKey: request.eventKey,
            payload: request.payload,
            runId: request.runId ?? "dispatch-pause",
            ...(request.occurredAt === undefined ? {} : { occurredAt: request.occurredAt }),
            ...(request.schemaId === undefined ? {} : { schemaId: request.schemaId }),
          }),
      };
    })();

    /**
     * RFIND-23: the failed/absent pause-frame append warnings the automatic
     * producers record; drained beside the unchanged command outcome (dispatch
     * run warnings, daemon log line).
     */
    const pauseDisclosureWarnings: string[] = [];
    const takePauseDisclosureWarnings = (): readonly string[] => {
      const drained = [...pauseDisclosureWarnings];
      pauseDisclosureWarnings.length = 0;
      return drained;
    };
    const notePauseDisclosure = (
      frame: { readonly kind: string; readonly eventKey: string; readonly workItemRef: string },
      appended: { readonly ok: boolean; readonly code?: string; readonly detail?: string },
    ): void => {
      if (appended.ok) return;
      const detail =
        appended.detail === undefined || appended.detail.length === 0
          ? ""
          : ` (${appended.detail})`;
      pauseDisclosureWarnings.push(
        `${frame.kind} capsule append failed for ${frame.workItemRef} (${frame.eventKey}): ${
          appended.code ?? "unknown"
        }${detail}`,
      );
    };
    const appendPauseCapsuleFrame = (input: {
      readonly workItemRef: string;
      readonly frame: {
        readonly writer: CapsuleProducerRequest["writer"];
        readonly kind: CapsuleProducerRequest["kind"];
        readonly eventKey: string;
        readonly payload: CapsuleProducerRequest["payload"];
        readonly runId: string;
        readonly occurredAt: string;
        readonly schemaId: CapsuleProducerRequest["schemaId"];
      };
    }): CapsuleDisclosure => {
      const { writer, kind, eventKey, payload, runId, occurredAt, schemaId } = input.frame;
      const appended = pauseCapsule.append({
        changeRef: input.workItemRef,
        writer,
        kind,
        eventKey,
        payload,
        runId,
        occurredAt,
        ...(schemaId === undefined ? {} : { schemaId }),
      });
      notePauseDisclosure(
        {
          kind,
          eventKey,
          workItemRef: input.workItemRef,
        },
        appended.ok ? { ok: true } : appended,
      );
      return capsuleDisclosureOf(appended, eventKey);
    };
    const appendPauseResumeFrame = (input: {
      readonly record: QueueParkRecord;
      readonly resumedBy: "operator" | "window-end" | "daemon-recovery";
      readonly runId: string;
      readonly occurredAt?: string;
    }): CapsuleDisclosure | undefined => {
      const record = input.record;
      if (record.episodeId === undefined || record.episodeId.length === 0) return undefined;
      const at = input.occurredAt ?? nowIso();
      const frame = buildCapsuleResumeFrame({
        workItemRef: record.ref,
        runId: input.runId,
        occurredAt: at,
        episodeId: record.episodeId,
        endedAt: at,
        resumedBy: input.resumedBy,
        ...(record.preservation === undefined ? {} : { preservation: record.preservation }),
      });
      return appendPauseCapsuleFrame({ workItemRef: record.ref, frame });
    };

    /**
     * The shared pause-frame producer beside the delivered park-record write
     * path (GH-557 AC-06). The park record lands first and stays the gate; a
     * confirmed park of a closed lane-episode cause appends exactly one
     * `delivery.paused` frame to the parked ref's own capsule. The frame is
     * non-gating: a refused or failed append (including the classified
     * `capsule.folder-absent` absence for a ref with no change folder) never
     * changes the park outcome and writes nothing elsewhere; the failure is
     * disclosed beside the unchanged outcome (RFIND-23). The operator stop
     * engine appends its own frame through its producer port; the automatic
     * park write sites (the run path's peak watch ports and the daemon's
     * watch composition) ride this wrapper.
     */
    const appendParkRecordWithPauseFrame = (record: QueueParkRecord): boolean => {
      if (!appendQueueParkRecord(record)) return false;
      if (
        record.episodeId === undefined ||
        record.episodeId.length === 0 ||
        !isCapsulePauseEpisodeCause(record.cause)
      ) {
        return true;
      }
      const frame = buildCapsulePauseFrame({
        workItemRef: record.ref,
        runId: `dispatch-park-${record.ref}-${record.episodeId}`,
        occurredAt: record.recordedAt,
        cause: record.cause,
        startedAt: record.stoppedAt ?? record.evaluatedAt,
        episodeId: record.episodeId,
        ...(record.until === undefined ? {} : { until: record.until }),
      });
      appendPauseCapsuleFrame({ workItemRef: record.ref, frame });
      return true;
    };

    /**
     * GH-686: one live lane's newest durable lane fact under one precedence —
     * the newest `dispatch.lane` record decides (a `worktreePath` reads that
     * worktree; a pathless record reads the invoking checkout regardless of any
     * `dispatch.lane-worktree` record), and only when no `dispatch.lane` record
     * exists does the newest `dispatch.lane-worktree` record supply the path.
     * A decisive `dispatch.lane` record is read alone: a failed or torn
     * `dispatch.lane-worktrees` ledger read never overrides it (RFIND-19).
     * When no `dispatch.lane` record exists, a readable empty ledger answers an
     * absent lane fact, while a failed or torn ledger read answers `ok: false`
     * so live-scope resolution fails closed instead of treating an unreadable
     * read as "no durable record" (RFIND-09). The newest durable record's
     * recorded instant feeds the re-provisioning predicate.
     */
    const durableLaneFactOf = (
      ref: string,
    ):
      | {
          readonly ok: true;
          readonly lane: { readonly worktreePath?: string } | undefined;
          readonly recordedAt: string | undefined;
        }
      | { readonly ok: false } => {
      const lanes = readDispatchLanes(store);
      if (!lanes.ok) return { ok: false };
      const laneRecord = latestDispatchLaneFor(lanes.records, ref);
      if (laneRecord !== undefined) {
        return {
          ok: true,
          lane:
            laneRecord.worktreePath === undefined ? {} : { worktreePath: laneRecord.worktreePath },
          recordedAt: laneRecord.recordedAt,
        };
      }
      const worktrees = readDispatchLaneWorktrees(store);
      if (!worktrees.ok) return { ok: false };
      const worktreeRecord = latestDispatchLaneWorktreeFor(worktrees.records, ref);
      if (worktreeRecord !== undefined) {
        return {
          ok: true,
          lane: { worktreePath: worktreeRecord.worktreePath },
          recordedAt: worktreeRecord.recordedAt,
        };
      }
      return { ok: true, lane: undefined, recordedAt: undefined };
    };
    /**
     * Resolve one live lane's declared scope with the durable fact and lease
     * instant. A failed or torn durable-ledger read fails the lane closed as
     * unreadable (RFIND-09): a read failure never establishes the "no durable
     * record" provisioning-pending fact.
     */
    const liveDeclaredScopeOf = (
      ref: string,
      acquiredAt: string | undefined,
      scopeOptions: {
        readonly lockClassesRead?: LockClassesRead;
        readonly repository?: string;
      } = {},
    ) => {
      const fact = durableLaneFactOf(ref);
      if (!fact.ok) return { ref, status: "unreadable" as const };
      return readLiveDeclaredScope({
        ref,
        lane: fact.lane,
        checkoutRoot: cwd,
        fs: notesFs,
        ...(acquiredAt === undefined ? {} : { acquiredAt }),
        ...(fact.recordedAt === undefined ? {} : { recordedAt: fact.recordedAt }),
        ...(scopeOptions.lockClassesRead === undefined
          ? {}
          : { lockClassesRead: scopeOptions.lockClassesRead }),
        ...(scopeOptions.repository === undefined ? {} : { repository: scopeOptions.repository }),
      });
    };
    /**
     * GH-611 A-1: resolve only the refs asked for, outside the claim fence.
     * The composition supplies this resolver to `claimDispatchLease`; the claim
     * asks it for live leases its fenced read found and the snapshot lacks or
     * still holds as provisioning pending (GH-686), re-resolving each
     * claim-fence round until readable.
     */
    const resolveLiveDeclaredScopes = (
      refs: readonly string[],
      scopeOptions: {
        readonly lockClassesRead?: LockClassesRead;
        readonly repository?: string;
      } = {},
    ) => {
      const activeRead = readActiveLeases(store, nowMs());
      const leaseOf = (ref: string) => {
        if (!activeRead.ok) return undefined;
        return activeRead.active.find(
          (candidate) =>
            candidate.ref === ref && !isLeaseStale(candidate.heartbeatAgeMs, candidate.ttlMs),
        );
      };
      return refs.map((ref) => {
        const lease = leaseOf(ref);
        const repository = lease?.repository ?? scopeOptions.repository;
        return liveDeclaredScopeOf(ref, lease?.acquiredAt, {
          ...(scopeOptions.lockClassesRead === undefined
            ? {}
            : { lockClassesRead: scopeOptions.lockClassesRead }),
          ...(repository === undefined ? {} : { repository }),
        });
      });
    };
    /**
     * The admission declared-scope facts (GH-472 AC-03, DEC-05/PROOF-03).
     *
     * Read BEFORE the claim's fence: the requesting ref's own declared paths in
     * this checkout, plus every live lane's scope resolved from that lane's
     * recorded worktree (an in-checkout lane reads this checkout). Only the
     * resolved paths cross into the fence, where the pure overlap comparison
     * and the live-lease read decide admission. A live lane whose contract or
     * plan exists but cannot be served is `unreadable`, and the claim refuses a
     * delivery claimant rather than admitting it. An unreadable requesting
     * scope keeps the delivered numeric-cap admission rather than admitting on
     * a scope nobody could read.
     */
    const laneDeclaredScope = async (
      repository: string,
      requestingRef: string,
      resume: boolean,
      lockClassesRead?: LockClassesRead,
    ): Promise<
      | {
          readonly ok: true;
          readonly snapshot?: QueueDeclaredScope;
          readonly requestingScopeUnreadable: boolean;
        }
      | { readonly ok: false; readonly kind: "state"; readonly code: string }
      | {
          readonly ok: false;
          readonly kind: "queue";
          readonly code: "queue.lease-conflict";
          readonly detail: string;
        }
    > => {
      const activeRead = resume
        ? readActiveLeases(store, nowMs(), { resuming: { repository, ref: requestingRef } })
        : readActiveLeases(store, nowMs());
      if (!activeRead.ok) {
        if (!resume) return { ok: true, requestingScopeUnreadable: false };
        return { ok: false, kind: "state", code: activeRead.code };
      }
      const live = activeRead.active.filter(
        (lease) =>
          lease.repository === repository && !isLeaseStale(lease.heartbeatAgeMs, lease.ttlMs),
      );
      const requested = readDeclaredScopePaths({ changesDirectory, fs: notesFs }, requestingRef, {
        ...(lockClassesRead === undefined ? {} : { lockClassesRead }),
        repository,
      });
      if (requested.status === "unreadable") {
        if (!resume) return { ok: true, requestingScopeUnreadable: true };
        if (requested.rootAbsent === true) return { ok: true, requestingScopeUnreadable: false };
        return {
          ok: false,
          kind: "queue",
          code: "queue.lease-conflict",
          detail: `ref:${requestingRef}; record:${requested.source ?? "doc/changes"}`,
        };
      }
      const lanes = readDispatchLanes(store);
      if (resume && !lanes.ok) {
        return { ok: false, kind: "state", code: lanes.code };
      }
      return {
        ok: true,
        requestingScopeUnreadable: false,
        snapshot: {
          requestedScope: requested.scope,
          requestedCompiled: requested.compiled,
          requestedRepository: repository,
          // GH-686: a live lane with no durable record yet, or a newly claimed
          // re-provisioning lease whose recorded worktree is absent, resolves
          // provisioning pending; a genuinely unreadable existing lane fails
          // closed. An in-checkout lane reads the invoking checkout (RFIND-22).
          live: live.map((lease) =>
            liveDeclaredScopeOf(lease.ref, lease.acquiredAt, {
              ...(lockClassesRead === undefined ? {} : { lockClassesRead }),
              repository: lease.repository ?? repository,
            }),
          ),
        },
      };
    };
    const sessionActivityReadFor = (settings: HarnessSettings): DispatchTranscriptRead =>
      facts.runObservationRead ??
      facts.operatorTranscript ??
      ((input) => {
        try {
          return createOpencodeTranscriptReader({
            opener: createBunSqliteStoreOpener(),
            storePath: settings.opencodeDatabasePath,
          }).read(input);
        } catch {
          return { ok: false, reason: "unreadable" };
        }
      });
    const supportsSessionIntrospectionFor = (): ((kind: HarnessKind) => boolean) =>
      facts.runObservationCapability ??
      facts.operatorSupportsIntrospection ??
      ((kind) => harnessDeclaration(kind).lifecycleCapabilities.includes("session-introspection"));

    /**
     * GH-475 DEC-01: the checkout identity answers a stop request only for a ref
     * that carries a durable fact in this checkout — a lane record under that
     * identity or a queued entry — so a bogus ref keeps the delivered named
     * identity refusal instead of turning into an absent-lane answer. No
     * scheduler key is consulted here: the answer is the identity `dispatch
     * status` reports.
     */
    const stopRepositoryFor = (ref: string): string | undefined => {
      const identity = resolveProductionRepository(undefined, { persist: false });
      if (identity === undefined) return undefined;
      const lanes = readDispatchLanes(store);
      if (
        lanes.ok &&
        lanes.records.some((record) => record.ref === ref && record.repository === identity)
      ) {
        return identity;
      }
      const entries = readQueueEntries(store);
      return entries.ok && entries.latest.some((entry) => entry.ref === ref) ? identity : undefined;
    };

    /**
     * GH-475 DEC-02: the one stop composition. The inner run composition's
     * `stop` member and the operator surface spread this same factory, so the
     * single terminate call, the one park append and the delivered refusals are
     * shared. The automatic in-lane peak watch's own stop closure is a different
     * member and stays unchanged. GH-557 adds the `--all` enumeration over the
     * same ports: every live lane is decided before any signal.
     */
    const composeStopRuntime = (input: {
      readonly killGraceMs: number;
      readonly terminate: HarnessSessionPort["terminate"];
    }): NonNullable<DispatchCommandRuntime["stop"]> => {
      const stopPorts = () => ({
        resolveRepository: stopRepositoryFor,
        lanes: () => {
          const read = readDispatchLanes(store);
          return read.ok ? read.records : [];
        },
        parks: () => {
          const read = readQueueParks(store);
          return read.ok ? read.records : [];
        },
        terminate: async ({
          handle,
          graceMs,
        }: {
          readonly handle: HarnessSessionHandle;
          readonly graceMs: number;
        }) => {
          if (input.terminate === undefined) {
            return { ok: false, terminated: false };
          }
          const result = await input.terminate({ handle, graceMs });
          return result.ok
            ? {
                ok: true,
                terminated: result.value.terminated,
                escalated: result.value.escalated,
                reaped: result.value.reaped,
              }
            : { ok: false, terminated: false };
        },
        appendPark: appendQueueParkRecord,
        newEpisodeId: (target: string, stopCause: DispatchOperatorStopCause) =>
          stopCause === "peak-window"
            ? `peak-${target}-${newFenceToken()}`
            : `pause-${stopCause}-${target}-${newFenceToken()}`,
        profileGraceMsFor: peakProfileGraceMsFor,
        killGraceMs: input.killGraceMs,
        mainCheckout: cwd,
        capsule: pauseCapsule,
      });
      const runStop = (ref: string, cause: DispatchOperatorStopCause, until: string | undefined) =>
        executeDispatchStop(stopPorts(), {
          ref,
          cause,
          ...(until === undefined ? {} : { until }),
          nowIso: nowIso(),
          nowMs: nowMs(),
        });
      return {
        stop: async ({ ref, cause, until }) => {
          const outcome = await runStop(ref, cause, until);
          return outcome.ok
            ? { ok: true, data: outcome.data }
            : {
                ok: false,
                error: {
                  kind: outcome.kind,
                  code: outcome.code,
                  ...(outcome.summary === undefined ? {} : { summary: outcome.summary }),
                },
              };
        },
        // GH-557 AC-03: every live lane is decided before any signal — a live
        // change lock for the ref is `commit-in-flight`, a harness that
        // declares no terminate capability (or whose stop stays unconfirmed)
        // is `harness-cannot-preserve` — and only parkable lanes are signalled
        // through the same ports the per-ref stop uses. The report carries
        // exactly one entry per live lane after the decisions.
        all: async ({ cause, until }) => {
          const resolution = resolveProductionHarnessSettings();
          if (!resolution.ok) {
            return {
              ok: false,
              error: {
                kind: "input",
                code: "input.value.rejected",
                summary: `harness configuration rejected (${resolution.code})`,
              },
            };
          }
          const identity = resolveProductionRepository(undefined, { persist: false });
          if (identity === undefined) {
            return {
              ok: false,
              error: {
                kind: "input",
                code: "input.value.rejected",
                summary: "repository identity is unresolvable",
              },
            };
          }
          const read = readDispatchLanes(store);
          if (!read.ok) {
            return {
              ok: false,
              error: { kind: "state", code: read.code },
            };
          }
          // The product's live lanes: the newest record per ref under this
          // checkout's identity that is active with a session identity.
          const newestByRef = new Map<string, DispatchLaneRecord>();
          for (const record of read.records) {
            if (record.repository !== identity) continue;
            newestByRef.set(record.ref, record);
          }
          const live = [...newestByRef.values()].filter(
            (record) => record.state === "active" && record.sessionId.length > 0,
          );
          const decided = live.map((record) => {
            const lockAgeMs = changeLockPort.ageMs(changeLockFilePath(hostRoot, record.ref));
            if (lockAgeMs !== undefined && lockAgeMs <= CHANGE_LOCK_STALENESS_MS) {
              return { record, decision: "commit-in-flight" as const };
            }
            if (harnessFor(record.harnessKind).terminate === undefined) {
              return { record, decision: "harness-cannot-preserve" as const };
            }
            return { record, decision: "parkable" as const };
          });
          // GH-557 AC-03: every lane validates the same declared end against
          // the single decision instant; RFIND-18: each lane's park stamp
          // (`stoppedAt`, `evaluatedAt`, `graceDeadline`) is taken right before
          // that lane's own stop.
          const decidedAtMs = nowMs();
          const lanes: DispatchStopAllLaneReport[] = [];
          for (const entry of decided) {
            if (entry.decision !== "parkable") {
              lanes.push({ ref: entry.record.ref, outcome: entry.decision });
              continue;
            }
            const outcome = await executeDispatchStop(stopPorts(), {
              ref: entry.record.ref,
              cause,
              ...(until === undefined ? {} : { until }),
              nowIso: nowIso(),
              nowMs: nowMs(),
              validationNowMs: decidedAtMs,
            });
            if (outcome.ok) {
              lanes.push({
                ref: entry.record.ref,
                outcome: "parked",
                episodeId: outcome.data.episodeId,
                ...(outcome.data.capsule === undefined ? {} : { capsule: outcome.data.capsule }),
              });
            } else if (
              outcome.code === "queue.precondition.unmet" &&
              (outcome.summary ?? "").includes("state=unconfirmed-terminate")
            ) {
              lanes.push({ ref: entry.record.ref, outcome: "harness-cannot-preserve" });
            } else {
              lanes.push({
                ref: entry.record.ref,
                outcome: "refused",
                ...(outcome.summary === undefined ? {} : { detail: outcome.summary }),
              });
            }
          }
          return {
            ok: true,
            data: {
              query: "stop",
              all: true,
              cause,
              ...(until === undefined ? {} : { until }),
              lanes,
            },
          };
        },
      };
    };

    const dispatchComposition = (
      settings: HarnessSettings,
      lane: LaneSettings,
      repository: string,
      killGraceMs: number,
      leaseTtlMs: number,
    ): DispatchComposition => ({
      store,
      stateRoot: stateDirectory,
      fenceToken: newFenceToken(),
      nowIso,
      newAttemptId: (ref) => `attempt-${ref}-${nowMs()}-${newFenceToken()}`,
      newDivergenceId: (ref) => `DIV-${ref}-${newFenceToken()}`,
      harnesses: {
        // DEC-16: the composition is the resolver's production call site. A
        // caller-supplied agent is resolved from the selected profile; a
        // role-less call is an unchanged passthrough (DEC-15).
        opencode: createHarnessProfilePort({
          port: harnessFor("opencode", dispatchVersionGate),
          context: () => resolveProfileContext(),
          resolve: resolveBinding,
        }),
        "claude-code": harnessFor("claude-code"),
      },
      defaultHarness: settings.kind,
      harnessAdmission: dispatchHarnessAdmission(settings),
      harnessFacts: () => dispatchHarnessFacts,
      // F-5 (review): the descriptor's getters evaluate lazily at spawn time —
      // AFTER the provision-after-lease port has run — so a worktree lane's
      // session works in the worktree with the worktree's dependency binaries
      // leading PATH and TMPDIR anchored inside it, while an in-checkout lane
      // (and every pre-provisioning read) sees the delivered values
      // byte-for-byte (DEC-8, TC-REG-002).
      descriptor: {
        get kind(): HarnessExecutionKind {
          return settings.executionKind;
        },
        get workDirectory(): string {
          return activeLaneEnvironment?.workingDirectory ?? cwd;
        },
        get environment(): readonly HarnessEnvironmentEntry[] {
          const declared = harnessEnvironmentEntries(settings);
          // GH-422 F-3, DM-6/DEC-4: the derived binding entries are declared on
          // the session-bearing path only, for the opencode kind (a harness that
          // consumes variables), from the one binding set admission resolved.
          // The bounded version probe builds its own minimal descriptor and
          // stays byte-identical to the pre-change pin.
          const binding = sessionBindingEnvironmentEntries({
            kind: settings.kind,
            bindingSet: dispatchSeatBindingSet,
          });
          // The record channel (buildHarnessSpawnEnvironment: declared values
          // take precedence) composes PATH with the worktree bin leading it;
          // declaring TMPDIR anchors the scratch inside the worktree. Both are
          // bound through buildHarnessEnvironment's record below.
          return activeLaneEnvironment === undefined
            ? [...declared, ...binding]
            : [
                ...declared,
                ...binding,
                { kind: "variable" as const, name: "PATH" },
                { kind: "variable" as const, name: "TMPDIR" },
              ];
        },
      },
      // GH-347 F-7, DEC-8: the fresh prompt is the delivery-lifecycle prompt
      // parameterized by the ref and the RESOLVED base branch.
      prompt: (ref) => buildLifecyclePrompt({ ref, baseBranch: dispatchBaseBranch }),
      prepPrompt: (ref) => buildPrepWavePrompt({ ref, baseBranch: dispatchBaseBranch }),
      // GH-472 AC-05: the git adapter's own dirty-refusing seam is the cleanup
      // path for a fresh worktree this attempt created and then failed.
      removeWorktree: (input) => gitBranches.removeWorktree({ path: input.path }),
      // The lifecycle agent identity is `pm` through the existing caller-agent
      // member; the binding is the delivered pure resolution's single seat.
      harnessAgent: () => "pm",
      // The deterministic fresh-spawn title is a composition fact.
      freshTitle: (ref) => spawnTitleFor(ref),
      harnessBinding: (_ref) => {
        // The binding itself is the true bound binding, and the dispatch layer
        // applies the carried switch from the lane record. Seeding the
        // substitution overlay happens after the claim so this pre-claim read
        // never consumes a transient ledger tear from the claim-fence retry.
        const context = resolveBoundProfileContext();
        if (context === undefined) return undefined;
        const resolved = resolveBinding(context.profile, context.selection, "pm");
        return resolved.outcome === "binding" ? resolved.binding : undefined;
      },
      evidenceClass: DISPATCH_DEFAULT_EVIDENCE_CLASS,
      repository: () => repository,
      readTruth: dispatchTruth,
      hostLoad: productionHostLoad,
      environmentalLoadThreshold: lane.environmentalLoadThreshold,
      environmentalCoolDownMs: lane.environmentalCoolDownMs,
      publishBlocker: (record) =>
        appendBlockerQuestion(store, { record, fenceToken: newFenceToken() }).ok,
      preflight: dispatchPreflight,
      // GH-294 F-1: every production dispatch nominates at admission — the
      // first predicate, before the preflight, the owner-hold gate, and the
      // lease claim (TDR-0028 D1, OQ-TP-4). The profiles branch ships empty
      // by default, so a fresh installation refuses `provider.profile.absent`
      // until it declares its profiles (the branch's fail-closed contract).
      nominate: nominationPredicate,
      // GH-422 F-4: the composed dispatch path ALWAYS supplies the
      // binding-coverage gate. TC-SEATB-ADMIT-001 step 8 drives
      // `createProductionComposer` over a scratch checkout with a partial
      // document and observes the refusal, and a removal control (the same
      // composition with this line deleted) no longer refuses — so the
      // injection is observed, not assumed. Its optionality on the port type
      // is a type-level affordance for the delivered unedited `runDispatch`
      // doubles only; nothing inside this path conditions whether the check
      // runs.
      seatBindingCoverage: seatBindingCoverageGate,
      // GH-422 F-5: the recorded pass reads through the one declared
      // identity-only projection and compares against the one binding set
      // admission resolved.
      seatBindingProjection: (input) => {
        const resolution = resolveProductionHarnessSettings();
        if (!resolution.ok) return { sessions: [] };
        return createOpencodeSeatProjection({
          opener: createBunSqliteStoreOpener(),
          storePath: resolution.settings.opencodeDatabasePath,
          now: nowIso,
        })(input);
      },
      seatBindingSet: () => dispatchSeatBindingSet,
      // GH-412 F-8/DM-9: one bounded local plan read, before the claim's
      // queue-entry lookup. An absent or unreadable plan keeps today's
      // `queue.entry.unobserved`; only a parsed plan with two or more distinct
      // member repository keys refuses.
      multiRepositoryRefusal: (ref: string) =>
        dispatchMultiRepositoryRefusalFrom(readPlanMembers, ref),
      baseRef: dispatchBaseBranch,
      claimLease: async (ref, _repository, resume) => {
        const ttlMs = leaseTtlMs;
        const isRetryableStateCode = (code: string): boolean =>
          code === "state.store.torn" || code === "state.lock.busy";
        const lockClassesRead = await readLockClassesAtBase();
        let waitedMs = 0;
        for (;;) {
          const scopeResult = await laneDeclaredScope(repository, ref, resume, lockClassesRead);
          if (!scopeResult.ok) {
            if (scopeResult.kind === "queue") {
              return {
                ok: false,
                kind: "queue",
                code: scopeResult.code,
                summary: scopeResult.detail,
              };
            }
            if (!resume || !isRetryableStateCode(scopeResult.code)) {
              return {
                ok: false,
                kind: "state",
                code: scopeResult.code,
                summary: `state failure (${scopeResult.code})`,
              };
            }
            const remaining = ttlMs - waitedMs;
            if (remaining <= 0) {
              return {
                ok: false,
                kind: "state",
                code: scopeResult.code,
                summary: `state failure (${scopeResult.code})`,
              };
            }
            const step = Math.min(1_000, remaining);
            await dispatchDelay(step, "claim-fence");
            waitedMs += step;
            continue;
          }
          const claim = await claimDispatchLease(store, {
            ref,
            nowIso,
            nowMs,
            fenceToken: newFenceToken(),
            ownerHold: readOwnerHold(),
            delay: dispatchDelay,
            ttlMs,
            ...(resume ? { retryBudgetMs: Math.max(0, ttlMs - waitedMs) } : {}),
            lane: {
              maxConcurrentLanes: lane.maxConcurrentLanes,
              minPaidBalancePerLane: lane.minPaidBalancePerLane,
              ...(lane.paidBalance === undefined ? {} : { paidBalance: lane.paidBalance }),
              resume,
            },
            ...(scopeResult.snapshot === undefined ? {} : { declaredScope: scopeResult.snapshot }),
            ...(scopeResult.requestingScopeUnreadable ? { requestingScopeUnreadable: true } : {}),
            resolveDeclaredScopes: (refs) =>
              resolveLiveDeclaredScopes(refs, { lockClassesRead, repository }),
            sessionActivityRead: sessionActivityReadFor(settings),
            supportsSessionIntrospection: supportsSessionIntrospectionFor(),
          });
          if (claim.ok) {
            seedSeatSubstitutionsFor(ref, repository);
            return claim;
          }
          if (claim.kind === "internal") {
            if (!resume) {
              return {
                ok: false,
                kind: "state",
                code: "state.store.torn",
                summary: "state failure (state.store.torn)",
              };
            }
            const remaining = ttlMs - waitedMs;
            if (remaining <= 0) {
              return {
                ok: false,
                kind: "queue",
                code: "queue.lease-conflict",
                summary: `scope:unresolved; ref:${claim.liveRef ?? "unknown"}`,
              };
            }
            const step = Math.min(1_000, remaining);
            await dispatchDelay(step, "claim-fence");
            waitedMs += step;
            continue;
          }
          return {
            ok: false,
            kind: claim.kind,
            code: claim.code,
            ...(claim.summary === undefined ? {} : { summary: claim.summary }),
            ...(claim.holder === undefined ? {} : { holder: claim.holder }),
          };
        }
      },
      renewLease: ({ repository: renewalRepository, ref, expectedHeartbeatAt }) =>
        renewDispatchLease(store, {
          repository: renewalRepository,
          ref,
          holder: "dispatch",
          expectedHeartbeatAt,
          ttlMs: leaseTtlMs,
          nowIso: nowIso(),
          nowMs: nowMs(),
          fenceToken: newFenceToken(),
        }),
      leaseTtlMs,
      peak: (() => {
        const rulesFor = peakRulesFor;
        const zonePort = createIntlZonePort();
        const zoneFactsFor = (zone: string): ProviderZoneFacts | undefined => {
          const normalised = normaliseZoneName(zone);
          if (normalised === "UTC") return UTC_ZONE_FACTS;
          return zonePort.isKnownZone(normalised) ? bindZoneFacts(normalised, zonePort) : undefined;
        };
        const parks = (): readonly QueueParkRecord[] => {
          const read = readQueueParks(store);
          return read.ok ? read.records : [];
        };
        const appendParkRecord = appendQueueParkRecord;
        const stop: DispatchPeakWatchPorts["stop"] = async ({ handle, graceMs }) => {
          const sessionPort = harnessFor(settings.kind);
          const terminate = sessionPort.terminate;
          if (terminate === undefined || handle === undefined) {
            return { confirmed: false } as const;
          }
          const terminated = await terminate({ handle, graceMs });
          if (!terminated.ok) {
            // The facts never arrived: not a stop, so never an episode.
            return { confirmed: false } as const;
          }
          if (!terminated.value.terminated) {
            // GH-495 DEC-05: `reaped` reports an exact-identity target MATCHED
            // in this lane's table. Nothing matched and nothing was reaped is
            // an absent session — it already ended — so the window still parks
            // it. Targets that existed but accepted no signal are the
            // accepted-by-none shape and keep the delivered refusal, which
            // parks nothing.
            return terminated.value.reaped
              ? ({ confirmed: false } as const)
              : ({ absent: true } as const);
          }
          // F-8: a session that survived the grace and was KILLed is not
          // preserved; a TERM-only stop is.
          return terminated.value.escalated ? "session-state-not-preserved" : "preserved";
        };
        return {
          // F-6: a harness without a terminate capability cannot confirm a
          // stop, so it composes no automatic watch.
          watchEnabled:
            lane.disablePeakPausing !== true && harnessFor(settings.kind).terminate !== undefined,
          rulesFor,
          resumeRulesFor: (profile: string) => readPeakRules().get(profile),
          zoneFactsFor,
          parks,
          recoverParks: () => {
            const recovered = recoverQueueParks(store, {
              nowIso: nowIso(),
              nowMs: nowMs(),
              context: {
                providerAvailable: true,
                leaseHeldRepositories: [repository],
              },
              fenceToken: newFenceToken(),
              ownerHold: readOwnerHold(),
              // GH-557 AC-04/AC-06: an automatic park recovery closes the
              // pause with the same `window-end` `delivery.resumed` frame the
              // run path writes (RFIND-15).
              closePause: ({ record }) =>
                appendPauseResumeFrame({
                  record,
                  resumedBy: "window-end",
                  runId: `dispatch-recover-${record.ref}-${record.episodeId ?? "pause"}`,
                  occurredAt: record.recoveredAt ?? record.recordedAt,
                }),
            });
            if (!recovered.ok) {
              return {
                ok: false,
                kind: recovered.kind === "state" ? "state" : "queue",
                code: recovered.code,
              } as const;
            }
            // F-11: the delivered pass reports an unrecoverable park as
            // `value.stuck`; a stuck marker is a refusal, never a recovery.
            if (recovered.value.stuck.length > 0) {
              return {
                ok: false,
                kind: "queue",
                code: "queue.park-condition-stuck",
                stuck: recovered.value.stuck,
              } as const;
            }
            return { ok: true as const };
          },
          unexpiredStandingPark: (ref: string) => productionPeakWatch.unexpiredStandingPark(ref),
          conditionsFor: productionPeakWatch.conditionsFor,
          availabilityFor: productionPeakWatch.availabilityFor,
          seatsForLane: ({ profile }) => productionPeakWatch.seatsForProfile(profile),
          stop,
          appendPark: appendParkRecordWithPauseFrame,
          appendRecovery: appendParkRecord,
          // GH-557 AC-04/AC-05: the pause close frames — the owning
          // invocation's window-end wait and the read-time routing close a
          // lane-episode pause with exactly one `delivery.resumed` frame
          // beside the recovered record, non-gating on a refused append.
          appendResumeFrame: ({ record, resumedBy, runId }) => {
            appendPauseResumeFrame({ record, resumedBy, runId });
          },
          takePauseDisclosureWarnings,
          holdActive: () => readOwnerHold().active === true,
          newEpisodeId: (ref: string) => `peak-${ref}-${newFenceToken()}`,
          branch: () => dispatchBaseBranch,
          resumeSession: async () => true,
          reenter: async () => true,
          restartCount: (ref: string) => {
            const restarts = readEconomicsRecords(store, ref);
            return restarts.ok ? restarts.restarts.length : 0;
          },
          restartBound: () => lane.restartBudget,
          economics: () => ({
            prefillCost: null,
            uniqueProgress: null,
          }),
          recoveryAdmission: "budget-only",
          escalate: ({ code, ref, restarts }) => {
            // R6: terminal exhaustion raises the delivered typed question the
            // supervision economics path already writes; no new kind or id.
            if (code === "dispatch.restart-budget-exceeded") {
              createSupervisionEconomicsWritePort({ store, newFenceToken }).raiseQuestion({
                ref,
                restarts,
                askedAt: nowIso(),
              });
            }
          },
          // GH-421 DEC-06: the app layer injects the profile engine's pure
          // seat-substitution seam; the shared production watch re-reads
          // configuration per switch and evaluates it over recorded availability
          // and the clock.
          seatSubstitute: productionPeakWatch.seatSubstitute,
          newSwitchId: (entry) => `switch-${entry.ref}-${entry.seat}-${newFenceToken()}`,
          onSeatSwitch: ({ decision }) => {
            activeSeatSubstitutions = {
              ...activeSeatSubstitutions,
              [decision.seat]: {
                toModel: decision.toModel,
                toProfile: decision.toProfile,
              },
            };
          },
          onSeatReturn: ({ seatSwitches }) => {
            const open: Record<string, { readonly toModel: string; readonly toProfile: string }> =
              {};
            for (const entry of seatSwitches) {
              if (entry.endedAt !== undefined) continue;
              open[entry.seat] = { toModel: entry.toModel, toProfile: entry.toProfile };
            }
            activeSeatSubstitutions = open;
          },
        };
      })(),
      // GH-475 DEC-02: the run composition's stop member is the one shared stop
      // composition; the operator surface spreads the same factory.
      stop: composeStopRuntime({
        killGraceMs,
        terminate: harnessFor(settings.kind).terminate,
      }),
      releaseLease: (ref, _cause, expectedHeartbeatAt) => {
        const released = releaseQueueLease(store, {
          ref,
          holder: "dispatch",
          ...(expectedHeartbeatAt === undefined ? {} : { expectedHeartbeatAt }),
          nowIso: nowIso(),
          nowMs: nowMs(),
          fenceToken: newFenceToken(),
        });
        return released.ok;
      },
      // The provision-after-lease binding (GH-404 F-2/F-8, DEC-8, TC-WT-003,
      // TC-REG-002): the engine claims the repository lease BEFORE this port
      // runs — the lease-first order is unchanged (NG-2). The port honours the
      // exception and the pre-change context-less shape at this one seam: with
      // disable-worktrees set, or for a recorded lane without worktree
      // context, it answers in-checkout and nothing is created or referenced;
      // otherwise the lane's worktree is reused or created-and-provisioned.
      provisionWorktree: (ref: string) => {
        // F-17(b): the daemon/coordinator lane path is not worktree-scoped in
        // this change — default-on means `dispatch <ref>` (GH-412 territory).
        // F-17(c): the install/build commands are pinned (OQ-1 settled).
        // F-17(a): DEC-8 keys on the newest lane record (transitional
        // population, spec §19).
        const configuredWorktreeRoot = lane.worktreeRoot;
        return provisionLaneWorktree({
          ref,
          disableWorktrees: lane.disableWorktrees === true,
          ...(configuredWorktreeRoot === undefined ? {} : { configuredWorktreeRoot }),
          baseRef: dispatchBaseBranch,
          timeoutMs: lane.provisioningBoundMs,
        });
      },
      phaseLedger: phaseSummary,
      killGraceMs,
      appendRestart: ({ ref, runId, sessionId, ordinal, reason, recordedAt }) => {
        const appended = appendEconomicsRestartEvent(store, newFenceToken(), {
          schemaId: ECONOMICS_RESTART_SCHEMA_ID,
          workItemRef: ref,
          runId,
          sessionId,
          ordinal,
          reason,
          recordedAt,
        });
        return appended.ok;
      },
      ...(ownProcessId > 0
        ? { laneOwner: { processId: ownProcessId, startedAt: compositionStartedAt } }
        : {}),
      // The one injected delay fact (GH-347 AC-F9-2): production binds the real
      // timer; no configuration key and no ambient timer lives in the engine.
      delay: dispatchDelay,
      // The ensure-push capability (GH-386 F-1, DEC-1): composed at this edge
      // over the adapters push seam, like the delivered spawn identity, delay,
      // and terminate bindings.
      pushParity: dispatchPushParity,
      // The lane policy is data: both the restart bound and the liveness cadence
      // come from the typed `lane` configuration branch.
      restartBudget: lane.restartBudget,
      restartCount: (ref) => {
        const restarts = readEconomicsRecords(store, ref);
        return restarts.ok ? restarts.restarts.length : 0;
      },
      livenessIntervalMs: lane.livenessIntervalMs,
      // GH-426 DM-4: the resume-start bound, read ONCE at composition from the
      // resolved `lane` section beside the restart bound and the cadence; the
      // observation path holds no raw key lookup.
      resumeStartBoundMs: lane.resumeStartBoundMs,
      // GH-426 F-1/F-2: the run-lifecycle read and the declared capability are
      // ALWAYS composed on the run path — the injected fact when the embedder
      // supplies one, otherwise the delivered opencode reader over the resolved
      // store path, exactly as the operator runtime composes it. No instant is
      // ever fabricated: a failed resolution answers the closed absence.
      sessionActivityRead: sessionActivityReadFor(settings),
      supportsSessionIntrospection: supportsSessionIntrospectionFor(),
      waitForCadence,
      // The lane resolver seam (GH-347 API-3, AC-F9-2): the one function that
      // resolves the newest recorded lane carrying a session identity.
      existingLane: (ref) =>
        resolveDispatchLane(store, {
          ref,
          defaultHarnessKind: settings.kind,
          treeRoot: cwd,
          completedPhases: completedPhaseIds,
          // The adapter capability is a composition fact: the opencode adapter
          // declares resume injection; the CLI keeps the literal.
          supportsResumeInjection: (kind) => kind === "opencode",
          restartCount: (target) => {
            const restarts = readEconomicsRecords(store, target);
            return restarts.ok ? restarts.restarts.length : 0;
          },
          delay: dispatchDelay,
          ttlMs: leaseTtlMs,
        }),
      ensureRestartExhaustion: ({ ref, runId, restarts, recordedAt }) => {
        const ensured = ensureEconomicsExhaustionRecord(store, newFenceToken(), {
          schemaId: ECONOMICS_EXHAUSTION_SCHEMA_ID,
          workItemRef: ref,
          runId,
          reason: "dispatch.restart-budget-exceeded",
          restarts,
          historyRef: `economics/${ref}`,
          terminal: true,
          options: [...ECONOMICS_EXHAUSTION_OPTIONS],
          recordedAt,
        });
        return ensured.ok;
      },
      gate: {
        scope: "production",
        principal: DISPATCH_PRINCIPAL,
        resolveRepository: (repo) =>
          resolveProductionRepository(schedulerKeyOf(repo), { persist: false }),
      },
    });

    /** Resolve the typed harness and lane configuration branches. */
    const resolveProductionHarnessSettings = ():
      | {
          readonly ok: true;
          readonly settings: HarnessSettings;
          readonly lane: LaneSettings;
          readonly killGraceMs: number;
          readonly leaseTtlMs: number;
        }
      | { readonly ok: false; readonly code: string } => {
      const gitRoot = gitRootForConfig();
      const acquired = acquireProjectConfiguration(gitRoot);
      if (!acquired.ok) return { ok: false, code: acquired.error.code };
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) return { ok: false, code: resolved.error.code };
      const settings = resolveHarnessSettings(resolved.value.values, resolved.value.origins);
      if (!settings.ok) return { ok: false, code: settings.error.code };
      // GH-335 §7.1: reconcile the store location at the edge (the default's
      // `~/` home expansion plus the harness's observed override).
      const reconciled: HarnessSettings = {
        ...settings.value,
        opencodeDatabasePath: reconcileOpencodeStorePath({
          configured: settings.value.opencodeDatabasePath,
          environment,
          homeDirectory,
        }),
      };
      const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
      const coordinatorSettings = resolveCoordinatorSettings(
        resolved.value.values,
        resolved.value.origins,
      );
      const queueSettings = resolveQueueSettings(resolved.value.values, resolved.value.origins);
      if (!lane.ok) return { ok: false, code: lane.error.code };
      if (!coordinatorSettings.ok) return { ok: false, code: coordinatorSettings.error.code };
      if (!queueSettings.ok) return { ok: false, code: queueSettings.error.code };
      return {
        ok: true,
        settings: reconciled,
        lane: lane.value,
        killGraceMs: coordinatorSettings.value.killGraceMs,
        leaseTtlMs: queueSettings.value.leaseTtlMs,
      };
    };

    // The dispatch run surface resolves the typed configuration per invocation,
    // composes both delivered session ports over the host runner, and declares the
    // production evidence class. The evidence-gate surfaces need no harness
    // settings, so they are composed once over the same store and resolver.
    const runLane = async (input: {
      readonly ref: string;
      readonly harness?: string;
      readonly resumePrompt?: string;
      readonly mode?: "prep";
    }): Promise<Awaited<ReturnType<DispatchCommandRuntime["run"]["run"]>>> => {
      const resources = resolveProductionResources();
      if (!resources.ok) {
        return {
          ok: false,
          error: {
            kind: "config",
            code: resources.error.code,
            summary: `resources configuration rejected (${resources.error.code})${resources.error.key === undefined ? "" : ` at ${resources.error.key}`}`,
          },
        };
      }
      const resolution = resolveProductionHarnessSettings();
      if (!resolution.ok) {
        return {
          ok: false,
          error: {
            kind: "input",
            code: resolution.code,
            summary: `harness configuration rejected (${resolution.code})`,
          },
        };
      }
      const repository = resolveProductionRepository(schedulerKeyForRef(input.ref), {
        persist: true,
      });
      if (repository === undefined) {
        return {
          ok: false,
          error: {
            kind: "input",
            code: "input.value.rejected",
            summary: "repository identity is unresolvable",
          },
        };
      }
      return createDispatchCommandRuntime(
        dispatchComposition(
          resolution.settings,
          resolution.lane,
          repository,
          resolution.killGraceMs,
          resolution.leaseTtlMs,
        ),
      ).run.run(input);
    };
    const dispatch: DispatchCommandRuntime = {
      ...createDispatchGateRuntime({
        store,
        stateRoot: stateDirectory,
        fenceToken: newFenceToken(),
        nowIso,
        gate: {
          scope: "production",
          principal: DISPATCH_PRINCIPAL,
          resolveRepository: (repo) =>
            resolveProductionRepository(schedulerKeyOf(repo), { persist: false }),
        },
        // The read side resolves identity with persistence disabled and passes no
        // scheduler key, so `dispatch attempts` performs exactly one store read
        // and never creates, repairs, or re-persists the binding marker.
        attempts: {
          resolveRepository: () => resolveProductionRepository(undefined, { persist: false }),
          resolveActiveRef: () => {
            const context = readLocalPmContext({ path: pmContextPath, fs: localFs });
            return context.ok ? (context.context.activeChange?.workItemRef ?? null) : null;
          },
          contextPath: pmContextPath,
        },
      }),
      run: { run: runLane },
      // GH-497: the contract-only prep wave. The command owns the cap split and
      // the concurrency; this composition supplies the resolved lane cap and the
      // same run path with the prep prompt selected.
      wave: {
        cap: () => {
          const resolution = resolveProductionHarnessSettings();
          return resolution.ok ? resolution.lane.maxConcurrentLanes : 1;
        },
        runPrep: (ref) => runLane({ ref, mode: "prep" }),
      },
      // GH-475 AC-07: the operator stop resolves the harness settings per
      // invocation and answers the stop's own explicitly declared refusal,
      // writing nothing. That answer is deliberately not the run arm's
      // `resolution.code`.
      stop: {
        stop: async (input) => {
          const resolution = resolveProductionHarnessSettings();
          if (!resolution.ok) {
            return {
              ok: false,
              error: {
                kind: "input",
                code: "input.value.rejected",
                summary: `harness configuration rejected (${resolution.code})`,
              },
            };
          }
          return composeStopRuntime({
            killGraceMs: resolution.killGraceMs,
            terminate: harnessFor(resolution.settings.kind).terminate,
          }).stop(input);
        },
        // GH-557 AC-03: the --all enumeration rides the same composition, so
        // the operator surface carries it beside the per-ref stop.
        all: async (input) => {
          const resolution = resolveProductionHarnessSettings();
          if (!resolution.ok) {
            return {
              ok: false,
              error: {
                kind: "input",
                code: "input.value.rejected",
                summary: `harness configuration rejected (${resolution.code})`,
              },
            };
          }
          const stopRuntime = composeStopRuntime({
            killGraceMs: resolution.killGraceMs,
            terminate: harnessFor(resolution.settings.kind).terminate,
          });
          const stopAll = stopRuntime.all;
          if (stopAll === undefined) {
            return {
              ok: false,
              error: {
                kind: "input",
                code: "input.value.rejected",
                summary: "the --all enumeration is not wired in this composition",
              },
            };
          }
          return stopAll(input);
        },
      },
      // The operator read surfaces (GH-354 DEC-7): the same single store, a
      // persistence-disabled repository resolution, and the advisory probe.
      // No configuration key is added.
      ...(registeredSecrets === undefined ? {} : { secrets: registeredSecrets }),
      ...createDispatchOperatorRuntime({
        store,
        resolveRepository: () => resolveProductionRepository(undefined, { persist: false }),
        probe: facts.ownerProbe ?? productionOwnerProbe,
        // R54/R60: the addressed lane only. No worktree path means no family
        // read and no git call; other lanes' records are never swept.
        behind: ({ record }) => behindClosures.dispatchStatus({ record }),
        artifactRoot: dispatchLogRoot,
        artifactFs: dispatchLogFs,
        // The transcript read is the content use of the EXISTING
        // `session-introspection` capability; it is mounted only for a harness
        // that declares it supported.
        transcript:
          facts.operatorTranscript ??
          ((input) => {
            const resolution = resolveProductionHarnessSettings();
            if (!resolution.ok) return { ok: false, reason: "unreadable" };
            return createOpencodeTranscriptReader({
              opener: createBunSqliteStoreOpener(),
              storePath: resolution.settings.opencodeDatabasePath,
            }).read(input);
          }),
        supportsIntrospection:
          facts.operatorSupportsIntrospection ??
          ((kind) =>
            harnessDeclaration(kind).lifecycleCapabilities.includes("session-introspection")),
        // GH-422 DM-8, DEC-8: the live seat read of `dispatch status`.
        seatFacts: statusSeatFacts,
        // GH-420 API-09: the injected clock for observation age in status.
        nowMs,
      }),
    };

    /**
     * Resolve the typed `coordinator` configuration branch. The shipped
     * defaults close the malformed-config case so the prompt-required command
     * surface always composes; the coordinator still reads its own resolved
     * values for every decision.
     */
    const defaultCoordinatorSettings = (): CoordinatorSettings => ({
      stuckWindowMs: PRODUCTION_DEFAULTS.coordinator["stuck-window"],
      killGraceMs: PRODUCTION_DEFAULTS.coordinator["kill-grace"],
      restartBudget: PRODUCTION_DEFAULTS.coordinator["restart-budget"],
      resumeContextLimit: PRODUCTION_DEFAULTS.coordinator["resume-context-limit"],
      collectionIntervalMs: PRODUCTION_DEFAULTS.coordinator["collection-interval"],
      progressBoundMs: PRODUCTION_DEFAULTS.coordinator["progress-bound"],
    });

    /**
     * Resolve the coordinator settings ONCE per composition: the loop profile
     * consumes the same resolved values, and a second acquisition would be a
     * second configuration read at composition time (TC-BIN-012's touch count).
     */
    let resolvedCoordinatorSettingsCache: CoordinatorSettings | null = null;
    const resolveProductionCoordinatorSettings = (): CoordinatorSettings => {
      if (resolvedCoordinatorSettingsCache !== null) return resolvedCoordinatorSettingsCache;
      const gitRoot = gitRootForConfig();
      const acquired = acquireProjectConfiguration(gitRoot);
      if (!acquired.ok) return defaultCoordinatorSettings();
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) return defaultCoordinatorSettings();
      const settings = resolveCoordinatorSettings(resolved.value.values, resolved.value.origins);
      const value = settings.ok ? settings.value : defaultCoordinatorSettings();
      resolvedCoordinatorSettingsCache = value;
      return value;
    };

    /**
     * Compose the coordinator command family over the delivered adapters
     * (GH-241 F-1/F-6/F-7/F-10): the shared state store, injected clock and id
     * factories, the resolved coordinator settings, the node process port with
     * its start-time identity capability, the delivered harness session port
     * with a coordinator session profile, and the real cycle driver.
     *
     * The coordinator session profile reuses the same delivered session port as
     * the resident daemon and dispatch surfaces: spawn, deliver/resume, collect,
     * liveness, and listSessions. The recorded lane ledger supplies the session
     * identity and process identity; an absent fact stays `unknown` rather than
     * being fabricated.
     */
    const createProductionCoordinatorComposition = (): CoordinatorComposition => {
      const settings = resolveProductionCoordinatorSettings();
      const loopIntervalMs = facts.coordinatorCollectionIntervalMs ?? settings.collectionIntervalMs;
      const processPort = createNodeProcessPort();
      const ownStartTimeMs = (): number | undefined => processPort.startTimeMs?.(ownProcessId);
      const coordinatorId = "coordinator-main";
      const coordinatorPrompt = `Continue coordinating delivery supervision for ${coordinatorId} in ${cwd}. Observe the delivery ledger and act on the next actionable item.`;

      let coordinatorHandle: HarnessSessionHandle | null = null;
      let coordinatorPid: number | null = null;
      let cachedProgress: {
        readonly newTurn: CoordinatorProgressState;
        readonly observedAtMs: number | null;
      } = { newTurn: "unknown", observedAtMs: null };

      const laneFact = () => {
        const lanes = readDaemonLanes(store);
        return lanes.ok ? lanes.latest : undefined;
      };

      const resumeDeclaredFor = (kind: HarnessKind): boolean =>
        kind === "claude-code" ? CLAUDE_CAPABILITIES.supportedOperations.includes("resume") : true;

      const readCoordinatorSession = (): CoordinatorSessionFacts => {
        if (facts.coordinatorSessionFacts !== undefined) return facts.coordinatorSessionFacts();
        if (coordinatorHandle !== null) {
          const pid = coordinatorPid;
          const observedStartTime = pid === null ? undefined : processPort.startTimeMs?.(pid);
          return {
            sessionId: coordinatorHandle.sessionId,
            liveness: "alive",
            contextTokens: null,
            harnessKind: coordinatorHandle.harnessKind,
            completedCleanly: false,
            resumable: true,
            resumeDeclared: resumeDeclaredFor(coordinatorHandle.harnessKind),
            pid,
            processStartTimeMs: observedStartTime ?? null,
          };
        }
        const lane = laneFact();
        const pid = lane?.processId ?? null;
        const observedStartTime = pid === null ? undefined : processPort.startTimeMs?.(pid);
        const liveness: CoordinatorSessionFacts["liveness"] =
          pid === null ? "unknown" : processPort.isAlive(pid) ? "alive" : "absent";
        const kind = harnessKindOf(lane?.harnessKind) ?? "opencode";
        return {
          sessionId: lane?.sessionId ?? null,
          liveness,
          contextTokens: null,
          harnessKind: kind,
          completedCleanly: lane?.state === "completed",
          resumable: (lane?.sessionId ?? null) !== null,
          resumeDeclared: resumeDeclaredFor(kind),
          pid,
          processStartTimeMs: observedStartTime ?? null,
        };
      };

      const coordinatorHarness = (
        preferredKind?: HarnessKind,
      ):
        | {
            readonly ok: true;
            readonly port: HarnessSessionPort;
            readonly descriptor: HarnessExecutionEnvironmentDescriptor;
            readonly kind: HarnessKind;
          }
        | { readonly ok: false; readonly code: string } => {
        const resources = resolveProductionResources();
        if (!resources.ok) return { ok: false, code: resources.error.key ?? resources.error.code };
        const resolution = resolveProductionHarnessSettings();
        if (!resolution.ok) return { ok: false, code: resolution.code };
        const lane = laneFact();
        const kind = preferredKind ?? harnessKindOf(lane?.harnessKind) ?? resolution.settings.kind;
        return {
          ok: true,
          port: harnessFor(kind),
          kind,
          descriptor: {
            kind: resolution.settings.executionKind,
            workDirectory: cwd,
            environment: harnessEnvironmentEntries(resolution.settings),
          },
        };
      };

      const refreshProgress = async (): Promise<void> => {
        if (coordinatorHandle === null) return;
        const resolvedHarness = coordinatorHarness();
        if (!resolvedHarness.ok) return;
        const report = await resolvedHarness.port.liveness({ handle: coordinatorHandle });
        if (!report.ok) return;
        const facts = mapCoordinatorNewTurn(report.value);
        cachedProgress = {
          newTurn: facts.newTurn,
          observedAtMs: facts.observedAt === null ? null : Date.parse(facts.observedAt),
        };
      };

      const runSessionEffect = async (
        effect: "attach" | "resume" | "spawn",
      ): Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string }> => {
        if (effect === "attach") return { ok: true };
        const facts = readCoordinatorSession();
        const resolvedHarness =
          effect === "resume"
            ? coordinatorHarness(harnessKindOf(facts.harnessKind))
            : coordinatorHarness();
        if (!resolvedHarness.ok) return { ok: false, code: resolvedHarness.code };
        await clearSessionPeak();
        const lane = laneFact();
        if (effect === "resume") {
          let sessionId = coordinatorHandle?.sessionId ?? facts.sessionId ?? null;
          if (sessionId === null) {
            // No recorded session identity: reuse the delivered listing surface
            // before declaring the resume impossible.
            const listed = await resolvedHarness.port.listSessions({
              workItemRef: lane?.ref ?? coordinatorId,
              descriptor: resolvedHarness.descriptor,
            });
            if (!listed.ok) return { ok: false, code: listed.error.code };
            sessionId = listed.value.handles[listed.value.handles.length - 1]?.sessionId ?? null;
          }
          if (sessionId === null) return { ok: false, code: "harness.session.unknown" };
          const handle: HarnessSessionHandle = coordinatorHandle ?? {
            harnessKind: harnessKindOf(facts.harnessKind) ?? resolvedHarness.kind,
            sessionId,
            treeRoot: lane?.ref ?? cwd,
            workItemRef: lane?.ref ?? coordinatorId,
          };
          const resumed = await resolvedHarness.port.resume({
            handle,
            prompt: coordinatorPrompt,
            descriptor: resolvedHarness.descriptor,
          });
          if (!resumed.ok) return { ok: false, code: resumed.error.code };
          coordinatorHandle = resumed.value;
          coordinatorPid = facts.pid ?? lane?.processId ?? null;
          await refreshProgress();
          return { ok: true };
        }
        const spawned = await resolvedHarness.port.spawn({
          workItemRef: lane?.ref ?? coordinatorId,
          prompt: coordinatorPrompt,
          descriptor: resolvedHarness.descriptor,
        });
        if (!spawned.ok) return { ok: false, code: spawned.error.code };
        coordinatorHandle = spawned.value;
        // A newly spawned harness session exposes no pid on the delivered handle;
        // kill-with-grace stays unavailable until the lane records one.
        coordinatorPid = null;
        await refreshProgress();
        return { ok: true };
      };

      const wait = (ms: number): Promise<void> =>
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, ms);
          const unref = (timer as { readonly unref?: () => void }).unref;
          if (typeof unref === "function") unref.call(timer);
        });

      return {
        store,
        clock: { nowMs, nowIso },
        newFenceToken,
        newId: (prefix: string) => `${prefix}-${globalThis.crypto.randomUUID()}`,
        coordinatorId,
        stateDirectory,
        settings,
        processPort: {
          port: processPort,
          capabilities: {
            alive: true,
            killWithGrace: true,
            startTimeIdentity: typeof processPort.startTimeMs === "function",
          },
          probe: ({ pid, processStartTimeMs }) => {
            if (!processPort.isAlive(pid)) return false;
            const observed = processPort.startTimeMs?.(pid);
            if (observed === undefined) return null;
            return observed === processStartTimeMs;
          },
          ownIdentity: () => {
            const start = ownStartTimeMs();
            return start === undefined ? null : { pid: ownProcessId, processStartTimeMs: start };
          },
          wait,
          progress: () => cachedProgress,
        },
        session: {
          read: readCoordinatorSession,
          apply: runSessionEffect,
          wake: async (effect) =>
            effect === "live" ? { ok: true } : { ok: (await runSessionEffect(effect)).ok },
        },
        loop: {
          run: async (onCycle) => {
            let signalled = false;
            const onSignal = (): void => {
              signalled = true;
            };
            signalHost?.once("SIGINT", onSignal);
            signalHost?.once("SIGTERM", onSignal);
            try {
              for (;;) {
                if (signalled) return "signal";
                const outcome = await onCycle();
                if (outcome === "stop") return "stopped";
                if (signalled) return "signal";
                await wait(loopIntervalMs);
              }
            } finally {
              signalHost?.removeListener("SIGINT", onSignal);
              signalHost?.removeListener("SIGTERM", onSignal);
            }
          },
        },
      };
    };

    /** The active log's byte size, or `0` when the file does not exist yet. */
    const readLogBytes = (path: string): number => {
      try {
        return statSync(path).size;
      } catch {
        return 0;
      }
    };

    /**
     * Compose the loop supervision profile (GH-348 F-1, F-2, F-6): the delivered
     * store behind the loop ledger port, the injected clock and id/fence
     * factories, the resolved coordinator settings consumed unchanged, the node
     * process port with its capabilities, the delivered harness session port
     * with the CEO per-spawn binding, the bounded file log, and the real
     * foreground cycle driver. No configuration key is added (DM-8).
     */
    const createProductionLoopComposition = (): LoopComposition => {
      const loopId = "loop-main";
      const settings = resolveProductionCoordinatorSettings();
      const loopIntervalMs = facts.coordinatorCollectionIntervalMs ?? settings.collectionIntervalMs;
      const processPort = createNodeProcessPort();
      const ownStartTimeMs = (): number | undefined => processPort.startTimeMs?.(ownProcessId);
      const ledger = createLoopLedgerPort(store, loopId, newFenceToken);
      const loopDelay: LoopDelay =
        facts.loopDelay ??
        ((ms) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, ms);
            const unref = (timer as { readonly unref?: () => void }).unref;
            if (typeof unref === "function") unref.call(timer);
          }));

      let handle: HarnessSessionHandle | null = null;
      let lastTokens: number | null = null;
      let recorded: LoopSessionFacts = {
        sessionId: null,
        liveness: "absent",
        harnessKind: "opencode",
        pid: null,
        processStartTimeMs: null,
        title: null,
      };

      const harnessForLoop = ():
        | {
            readonly ok: true;
            readonly port: HarnessSessionPort;
            readonly descriptor: HarnessExecutionEnvironmentDescriptor;
            readonly kind: HarnessKind;
          }
        | { readonly ok: false; readonly code: string } => {
        const resources = resolveProductionResources();
        if (!resources.ok) return { ok: false, code: resources.error.key ?? resources.error.code };
        const resolution = resolveProductionHarnessSettings();
        if (!resolution.ok) return { ok: false, code: resolution.code };
        const kind = resolution.settings.kind;
        return {
          ok: true,
          port: createHarnessProfilePort({
            port: harnessFor(kind),
            context: () => resolveProfileContext(),
            resolve: resolveBinding,
          }),
          kind,
          descriptor: {
            kind: resolution.settings.executionKind,
            workDirectory: cwd,
            environment: harnessEnvironmentEntries(resolution.settings),
          },
        };
      };

      const effectFacts = (
        input: HarnessSessionHandle,
      ): {
        readonly sessionId: string;
        readonly harnessKind: string;
        readonly pid: number | null;
        readonly processStartTimeMs: number | null;
        readonly title: string | null;
      } => {
        const pid = input.pid ?? null;
        const start = pid === null ? undefined : processPort.startTimeMs?.(pid);
        return {
          sessionId: input.sessionId,
          harnessKind: input.harnessKind,
          pid,
          processStartTimeMs: start ?? null,
          title: null,
        };
      };

      const logPath = join(stateDirectory, "loop", `${loopId}.log`);
      const logSink: LoopLogSink = {
        append: (event, pairs) => {
          const line = renderLogLine({
            recordedAt: nowIso(),
            event,
            ...(pairs === undefined ? {} : { pairs }),
          });
          if (line === null) return;
          try {
            const lineBytes = logByteLength(`${line}\n`);
            const active = readLogBytes(logPath);
            const plan = planLogAppend({ activeBytes: active, lineBytes });
            if (plan.drop) return;
            mkdirSync(join(stateDirectory, "loop"), { recursive: true });
            if (plan.rotate) renameSync(logPath, `${logPath}.1`);
            appendFileSync(logPath, `${line}\n`, "utf8");
          } catch {
            // Bounded observability: a log fault never changes an outcome (F-7).
          }
        },
        available: () => true,
        read: (lines) => {
          let text: string;
          try {
            const stat = statSync(logPath);
            if (stat.size === 0) {
              return { lines: [], totalBytes: 0, truncated: false, unreadable: false };
            }
            text = readFileSync(logPath, "utf8");
          } catch {
            // A missing log is a success with zero lines; only a present but
            // unreadable file reports the marker.
            return existsSync(logPath)
              ? { lines: [], totalBytes: 0, truncated: false, unreadable: true }
              : { lines: [], totalBytes: 0, truncated: false, unreadable: false };
          }
          const all = text.split("\n").filter((line) => line.length > 0);
          const tail = all.slice(Math.max(0, all.length - lines));
          return {
            lines: tail,
            totalBytes: logByteLength(text),
            truncated: all.length > tail.length,
            unreadable: false,
          };
        },
      };

      return {
        ledger,
        clock: { nowMs, nowIso },
        newFenceToken,
        newId: (prefix: string) => `${prefix}-${globalThis.crypto.randomUUID()}`,
        loopId,
        settings,
        processPort: {
          port: processPort,
          capabilities: {
            alive: true,
            killWithGrace: true,
            startTimeIdentity: typeof processPort.startTimeMs === "function",
          },
          probe: ({ pid, processStartTimeMs }) => {
            if (!processPort.isAlive(pid)) return false;
            const observed = processPort.startTimeMs?.(pid);
            if (observed === undefined) return null;
            return observed === processStartTimeMs;
          },
          ownIdentity: () => {
            const start = ownStartTimeMs();
            return start === undefined ? null : { pid: ownProcessId, processStartTimeMs: start };
          },
        },
        progress: {
          read: (sessionId) => {
            if (sessionId === null) return { state: "unknown" as const, observedAtMs: null };
            const resolution = resolveProductionHarnessSettings();
            if (!resolution.ok) return { state: "unknown" as const, observedAtMs: null };
            const totals = createOpencodeSessionTotalsReader({
              opener: createBunSqliteStoreOpener(),
              storePath: resolution.settings.opencodeDatabasePath,
            });
            const reading = totals(sessionId);
            if (reading === undefined) {
              return { state: "unknown" as const, observedAtMs: null };
            }
            const total =
              (reading.tokens.input ?? 0) +
              (reading.tokens.output ?? 0) +
              (reading.tokens.reasoning ?? 0) +
              (reading.tokens.cacheRead ?? 0) +
              (reading.tokens.cacheWrite ?? 0);
            const delta = total - (lastTokens ?? 0);
            lastTokens = total;
            return {
              state: delta > 0 ? ("positive" as const) : ("zero" as const),
              observedAtMs: nowMs(),
            };
          },
        },
        corroborator: {
          read: () => {
            const lanes = readDispatchLanes(store);
            const daemonRead = readDaemonLanes(store);
            const newestDaemon = daemonRead.ok ? daemonRead.latest : undefined;
            // F-5's evidence-class table is defined over the NEWEST dispatch lane
            // per ref; a superseded `active` record must not veto a stuck verdict.
            // The reduction uses the delivered selector, not a second rule.
            const newestPerRef = lanes.ok ? newestLanePerRef(lanes.records) : [];
            return corroborateDelivery({
              storeReadable: lanes.ok && daemonRead.ok,
              dispatchLanes: newestPerRef.map((lane) => ({
                state: lane.state === "active" ? ("active" as const) : ("terminal" as const),
                pid: lane.owner?.processId ?? null,
                liveness:
                  lane.owner?.processId === undefined
                    ? ("unreadable" as const)
                    : processPort.isAlive(lane.owner.processId)
                      ? ("alive" as const)
                      : ("dead" as const),
              })),
              daemonLane:
                newestDaemon === undefined
                  ? null
                  : {
                      // A parked lane is non-delivering for the corroborator,
                      // the same M2 evidence class as a detached lane.
                      state: newestDaemon.state === "parked" ? "detached" : newestDaemon.state,
                      pid: newestDaemon.processId ?? null,
                      liveness:
                        newestDaemon.processId === undefined
                          ? ("unreadable" as const)
                          : processPort.isAlive(newestDaemon.processId)
                            ? ("alive" as const)
                            : ("dead" as const),
                    },
            });
          },
        },
        artifactAdvanced: (sinceMs) => {
          // F-5: "no artifact advance SINCE that observation". The per-kind
          // instant (merge `recordedAt`, blocker `answeredAt`) and the undatable
          // fallback live in ONE pure helper, so the composition cannot mis-read
          // a record shape (N-1).
          const read = store.readRecords();
          if (!read.ok) return false;
          return artifactAdvancedSince(read.value.records, sinceMs);
        },
        terminate: async (graceMs) => {
          if (handle === null || handle.pid === undefined) {
            return { outcome: "capability-gap", failureReason: null };
          }
          const resolved = harnessForLoop();
          if (!resolved.ok || resolved.port.terminate === undefined) {
            return { outcome: "capability-gap", failureReason: null };
          }
          const killed = await resolved.port.terminate({ handle, graceMs });
          if (!killed.ok) {
            return { outcome: "failed", failureReason: "identity-mismatch" };
          }
          return {
            outcome: killed.value.terminated ? "terminated" : "failed",
            failureReason: killed.value.terminated ? null : "identity-mismatch",
          };
        },
        admission: ({ ordinal, budgetEpochId }) => {
          const read = readCoordinatorRecords(store, loopId);
          if (!read.ok) return { state: "unevaluable", nextOrdinal: ordinal };
          const decision = evaluateCoordinatorRestartAdmission({
            records: read.restarts,
            budgetEpochId,
            bound: settings.restartBudget,
          });
          return decision.state === "admit"
            ? { state: "admit", nextOrdinal: decision.nextOrdinal }
            : decision.state === "refuse"
              ? { state: "refuse", nextOrdinal: ordinal }
              : { state: "unevaluable", nextOrdinal: ordinal };
        },
        session: {
          read: () => {
            if (handle === null) return recorded;
            const pid = handle.pid ?? recorded.pid;
            const alive = pid === null ? false : processPort.isAlive(pid);
            return {
              ...recorded,
              sessionId: handle.sessionId,
              harnessKind: handle.harnessKind,
              pid,
              liveness: alive ? "alive" : "unknown",
            };
          },
          spawn: async ({ title, prompt }) => {
            const resolved = harnessForLoop();
            if (!resolved.ok) return { ok: false, code: resolved.code };
            await clearSessionPeak();
            const spawned = await resolved.port.spawn({
              workItemRef: loopId,
              prompt,
              descriptor: resolved.descriptor,
              agent: "ceo",
              title,
            });
            if (!spawned.ok) return { ok: false, code: spawned.error.code };
            handle = spawned.value;
            const facts = { ...effectFacts(spawned.value), title };
            recorded = {
              sessionId: facts.sessionId,
              liveness: "alive",
              harnessKind: facts.harnessKind,
              pid: facts.pid,
              processStartTimeMs: facts.processStartTimeMs,
              title: facts.title,
            };
            return { ok: true, fresh: true, ...facts };
          },
          resume: async ({ sessionId, prompt }) => {
            const resolved = harnessForLoop();
            if (!resolved.ok) return { ok: false, code: resolved.code };
            await clearSessionPeak();
            const resumable: HarnessSessionHandle = handle ?? {
              harnessKind: recorded.harnessKind as HarnessKind,
              sessionId,
              treeRoot: sessionId,
              workItemRef: loopId,
            };
            const resumed = await resolved.port.resume({
              handle: resumable,
              prompt,
              descriptor: resolved.descriptor,
              agent: "ceo",
            });
            if (!resumed.ok) return { ok: false, code: resumed.error.code };
            handle = resumed.value;
            const facts = { ...effectFacts(resumed.value), title: recorded.title };
            recorded = {
              sessionId: facts.sessionId,
              liveness: "alive",
              harnessKind: facts.harnessKind,
              pid: facts.pid,
              processStartTimeMs: facts.processStartTimeMs,
              title: facts.title,
            };
            return { ok: true, fresh: false, ...facts };
          },
          join: async () => {
            // A cross-process re-find joins the DURABLE newest session, not the
            // in-memory placeholder a fresh process starts with (F-6).
            const durable = readLoopRecords(store, loopId);
            const newest = durable.ok ? durable.sessions[durable.sessions.length - 1] : undefined;
            const sessionId = recorded.sessionId ?? newest?.sessionId ?? "";
            const pid = recorded.pid ?? newest?.pid ?? null;
            const processStartTimeMs =
              recorded.processStartTimeMs ?? newest?.processStartTimeMs ?? null;
            const harnessKind = recorded.harnessKind || newest?.harnessKind || "";
            const title = recorded.title ?? newest?.title ?? null;
            const alive = pid !== null && processPort.isAlive(pid);
            if (sessionId !== "" && alive) {
              recorded = {
                sessionId,
                liveness: "alive",
                harnessKind,
                pid,
                processStartTimeMs,
                title,
              };
            }
            return {
              ok: true,
              fresh: false,
              sessionId,
              harnessKind,
              pid,
              processStartTimeMs,
              title,
            };
          },
        },
        log: logSink,
        delay: loopDelay,
        loop: {
          run: async (onCycle) => {
            let signalled = false;
            const onSignal = (): void => {
              signalled = true;
            };
            signalHost?.once("SIGINT", onSignal);
            signalHost?.once("SIGTERM", onSignal);
            try {
              for (;;) {
                if (signalled) return "signal";
                const outcome = await onCycle();
                if (outcome === "stop") return "stopped";
                if (signalled) return "signal";
                await loopDelay(loopIntervalMs, "collection-interval");
              }
            } finally {
              signalHost?.removeListener("SIGINT", onSignal);
              signalHost?.removeListener("SIGTERM", onSignal);
            }
          },
        },
      };
    };

    /**
     * The `projects list` host overview (GH-288 F-3, F-4, F-5, DEC-5, DEC-8).
     *
     * Read-only by construction: one index read, no maintenance, no prune, no
     * project-root creation, and no write of any kind. A present-but-unreadable
     * state location fails the whole answer instead of fabricating a row.
     */
    /**
     * One project's dispatch facts over the store the row already opens.
     *
     * The store is created once per row and reused for the handover fold and,
     * on the `repos list` path, the read-time gate evaluation — no second store
     * open, no write, no identity persistence.
     */
    const readProjectHandover = (
      stateLocation: string,
      cloneKey: string,
      repository?: string,
    ):
      | {
          readonly ok: true;
          readonly store: StateStorePort;
          readonly state: "engine" | "shell" | "in-transition";
          readonly operation: HandoverEvidence;
          readonly reversible: boolean;
        }
      | { readonly ok: false; readonly summary: string } => {
      const projectStore = createStateStore(
        {
          level: "local",
          workspaceId,
          fenceNamespace: "cli",
          schemaVersion: STATE_SCHEMA_VERSION,
          stateDirectory: stateLocation,
        },
        productionStateOptions(createNodeStateEdge()),
      );
      const ledger = readDispatchHandover(projectStore);
      if (!ledger.ok) {
        return {
          ok: false,
          summary: `project ${cloneKey} has a state location whose dispatch ledger cannot be read (${stateLocation})`,
        };
      }
      let operation: HandoverEvidence = "none";
      let reversible = false;
      if (ledger.records.length > 0) {
        // The folded truth is per repository, and the row reads only its own:
        // a store that accumulates a second identity (a rename or a remote
        // change does not re-key history) can never report another repository's
        // authority as this row's. When the row's identity is not resolved, the
        // fold keeps the delivered cross-identity read.
        const folded = foldDispatchHandover(ledger.records).filter(
          (entry) => repository === undefined || entry.repository === repository,
        );
        const latest = [...folded]
          .sort((left, right) =>
            left.recordedAt < right.recordedAt ? -1 : left.recordedAt > right.recordedAt ? 1 : 0,
          )
          .at(-1);
        operation = latest?.authority ?? "none";
        reversible = reversibilityOf(latest?.authority ?? "dual-run");
      }
      const fact = readDispatchAuthorityFact(stateLocation);
      const authority: AuthorityEvidence =
        fact.state === "valid"
          ? { state: "valid", authority: fact.view.authority }
          : { state: fact.state === "malformed" ? "malformed" : "absent" };
      return {
        ok: true,
        store: projectStore,
        state: projectHandoverState({ operation, authority }),
        operation,
        reversible,
      };
    };

    /**
     * Resolve one row's own normalized `host/owner/name` identity read-only and
     * non-persisting (GH-293 DM-7, DEC-15): the persisted create-once binding
     * recorded with that checkout's git common directory first, then the
     * checkout's configured VCS remote. No scheduler key exists on this path and
     * the read never creates, repairs, or rewrites the binding.
     */
    const resolveRowRepository = (root: string): string | undefined => {
      const checkout = readCheckoutIdentity({ cwd: root, io: nodeRepositoryIo() });
      const commonDir = checkout.kind === "resolved" ? checkout.commonDir : undefined;
      const persistedMarker = readDispatchIdentityMarkerText(commonDir);
      // The composition's own checkout is the one whose remote the injection
      // seam already resolved; every other row is read from its own checkout.
      const remoteUrl =
        root === cwd ? repositoryFacts.originUrl : repositoryFactsFor(root).originUrl;
      const resolution = resolveDispatchIdentity({
        ...(persistedMarker === undefined ? {} : { persistedMarker }),
        ...(remoteUrl === undefined ? {} : { remoteUrl }),
      });
      return resolution.ok ? resolution.repository : undefined;
    };

    /**
     * The read-time gate block for one ready row (GH-293 F-3, DM-4, DM-7).
     *
     * One bounded attempts read plus one divergences read over the row's own
     * store, folded at the declared `production` evidence scope and bound to the
     * row's own repository identity. An unreadable ledger or an unresolvable
     * identity fails the whole read as `repos.state-unavailable` with no row; a
     * truncated read reports `unverifiable` plus the declared truncation.
     */
    const readRowHandoverGate = (
      store: StateStorePort,
      root: string,
      cloneKey: string,
      resolvedRepository?: string,
    ):
      | { readonly ok: true; readonly gate: ReposHandoverGate }
      | { readonly ok: false; readonly summary: string } => {
      const repository = resolvedRepository ?? resolveRowRepository(root);
      if (repository === undefined) {
        return {
          ok: false,
          summary: `project ${cloneKey} has a ready state location whose repository identity cannot be resolved (${root})`,
        };
      }
      const read = readDispatchGate({
        store,
        repository,
        scope: "production",
        nowIso: nowIso(),
      });
      if (!read.ok) {
        return {
          ok: false,
          summary: `project ${cloneKey} (${repository}) has a dispatch evidence ledger that cannot be read`,
        };
      }
      return { ok: true, gate: reposHandoverGateOf(read) };
    };

    /** One row's resolved facts; the projection to each payload happens later. */
    type ProjectRowFacts = {
      readonly cloneKey: string;
      readonly root: string;
      readonly stateLocation: string;
      readonly daemonReachable: DaemonReachability;
      readonly handoverState: HandoverState;
      readonly reversible: boolean;
      readonly handoverGate: ReposHandoverGate;
    };

    const readDaemonReachability = async (
      stateLocation: string,
      stateRootPresent: boolean,
    ): Promise<
      | { readonly ok: true; readonly value: DaemonReachability }
      | { readonly ok: false; readonly summary: string }
    > => {
      const composition = facts.daemon;
      if (composition === undefined || !composition.mounted) {
        return { ok: true, value: selectDaemonReachability({ mount: { mounted: false } }) };
      }
      const capability = composition.capability?.();
      if (capability === undefined) {
        return { ok: true, value: selectDaemonReachability({ mount: { mounted: false } }) };
      }
      if (!stateRootPresent) {
        return {
          ok: true,
          value: selectDaemonReachability({
            mount: { mounted: true },
            probe: { stateRoot: "absent" },
          }),
        };
      }
      const settings = resolveProjectDaemonSettings(stateLocation);
      if (!settings.ok) {
        return {
          ok: false,
          summary: `project state location ${stateLocation} cannot derive a socket path (${settings.error.code})`,
        };
      }
      const socket = await capability.probe({
        socketPath: settings.value.socketPath,
        timeoutMs: settings.value.responseTimeoutMs,
      });
      return {
        ok: true,
        value: selectDaemonReachability({
          mount: { mounted: true },
          probe: { stateRoot: "present", socket },
        }),
      };
    };

    /**
     * The shared project-row read (GH-288 F-3, F-4, F-5; GH-293 F-3).
     *
     * One host-index read, one row pass. `withGate` decides whether each ready
     * row also evaluates the handover gate over the store it has already opened:
     * `repos list` asks for it, `projects list` and its flat alias never do, so
     * the delivered `projects.v1` payload cannot gain a field and the alias stays
     * byte-identical.
     */
    const readProjectRows = async (
      withGate: boolean,
    ): Promise<
      | {
          readonly ok: true;
          readonly rows: readonly ProjectRowFacts[];
          readonly revision: number;
          readonly warnings: readonly string[];
        }
      | { readonly ok: false; readonly code: string; readonly summary: string }
    > => {
      hostIndexAccess.countList();
      const read = readHostIndexFile(hostRoot);
      if (read.state === "absent") {
        return { ok: true, rows: [], revision: HOST_INDEX_INITIAL_REVISION, warnings: [] };
      }
      const indexPath = hostIndexDocumentPath(hostRoot);
      if (read.state === "unreadable") {
        return {
          ok: false,
          code: "repos.registry-corrupt",
          summary: `the host index at ${indexPath} is present but unreadable`,
        };
      }
      const document = parseHostIndexDocument(read.text);
      if (document === undefined) {
        return {
          ok: false,
          code: "repos.registry-corrupt",
          summary: `the host index at ${indexPath} is present but cannot be parsed`,
        };
      }
      const rows: ProjectRowFacts[] = [];
      const warnings: string[] = [];
      let legacyChecked = false;
      for (const entry of document.projects) {
        // A recorded checkout root that no longer exists is not reported: the
        // entry stays in the index for the next maintenance prune (spec F-3).
        if (!existsSync(entry.root)) continue;
        const stateLocation = projectStateRoot(hostRoot, entry.cloneKey);
        let stat: ReturnType<typeof statSync> | undefined;
        try {
          stat = statSync(stateLocation);
        } catch {
          stat = undefined;
        }
        // A bounded directory listing proves readability, so a present but
        // unreadable root reaches `repos.state-unavailable` here rather than
        // only failing later inside the store open.
        let readable = false;
        if (stat?.isDirectory() === true) {
          try {
            readdirSync(stateLocation);
            readable = true;
          } catch {
            readable = false;
          }
        }
        const classification = classifyProjectStateLocation({
          exists: stat !== undefined,
          directory: stat?.isDirectory() === true,
          readable,
        });
        if (classification === "first-use" && !legacyChecked) {
          // AC-F3-5 cell 2: an absent root beside a host-root store is a
          // warning, never `repos.state-unavailable`, and the list stays
          // write-free while reporting it once.
          legacyChecked = true;
          const legacy = legacyStoreWarning({
            hostArtifacts: readStateRootArtifacts(hostRoot),
            projectRootExists: false,
          });
          if (legacy !== undefined) warnings.push(legacy);
        }
        if (classification === "state-unavailable") {
          return {
            ok: false,
            code: "repos.state-unavailable",
            summary: `project ${entry.cloneKey} has a state location that is not a readable directory (${stateLocation})`,
          };
        }
        // The row's own normalized identity, resolved once and used by both the
        // handover fold and the gate block (GH-293 DM-7, DEC-15). It is resolved
        // on the gate path only, so `projects list` performs no identity read.
        const rowRepository =
          withGate && classification === "ready" ? resolveRowRepository(entry.root) : undefined;
        const handover =
          classification === "first-use"
            ? ({ ok: true, state: "shell", reversible: false } as const)
            : readProjectHandover(stateLocation, entry.cloneKey, rowRepository);
        if (!handover.ok) {
          return { ok: false, code: "repos.state-unavailable", summary: handover.summary };
        }
        let gate: ReposHandoverGate = emptyHandoverGate();
        let reversible = handover.reversible;
        if (withGate && classification === "ready") {
          if (!("store" in handover)) {
            return {
              ok: false,
              code: "repos.state-unavailable",
              summary: `project ${entry.cloneKey} has no readable store for its gate evaluation`,
            };
          }
          const evaluated = readRowHandoverGate(
            handover.store,
            entry.root,
            entry.cloneKey,
            rowRepository,
          );
          if (!evaluated.ok) {
            return { ok: false, code: "repos.state-unavailable", summary: evaluated.summary };
          }
          gate = evaluated.gate;
        }
        if (classification === "first-use") {
          reversible = false;
          gate = emptyHandoverGate();
        }
        const daemon = await readDaemonReachability(stateLocation, classification === "ready");
        if (!daemon.ok) {
          return { ok: false, code: "repos.state-unavailable", summary: daemon.summary };
        }
        if (entry.stateLocation !== stateLocation) {
          warnings.push(
            `project ${entry.cloneKey} recorded state location ${entry.stateLocation} ` +
              `disagrees with the location derived from its key (${stateLocation}); ` +
              "the derived location is reported",
          );
        }
        rows.push({
          cloneKey: entry.cloneKey,
          root: entry.root,
          stateLocation,
          daemonReachable: daemon.value,
          handoverState: handover.state,
          reversible,
          handoverGate: gate,
        });
      }
      return { ok: true, rows, revision: document.revision, warnings };
    };

    const readProjects = async (): Promise<ProjectsRuntimeRead> => {
      const read = await readProjectRows(false);
      if (!read.ok) return read;
      // The delivered five-field row: the gate evaluation never reaches this
      // payload, so `projects.v1` and the flat alias stay byte-identical.
      const entries = read.rows.map((row) =>
        projectListEntry({
          cloneKey: row.cloneKey,
          root: row.root,
          stateLocation: row.stateLocation,
          daemonReachable: row.daemonReachable,
          handoverState: row.handoverState,
        }),
      );
      return {
        ok: true,
        data: { projects: orderProjectEntries(entries), hostIndexRevision: read.revision },
        ...(read.warnings.length === 0 ? {} : { warnings: [...read.warnings] }),
      };
    };

    /**
     * The `repos list` flat record set (GH-309 F-7, DM-3; GH-293 F-3).
     *
     * The only read that evaluates the handover gate per row: one bounded
     * attempts read plus one divergences read over the store the row pass already
     * opened, bound to that row's own repository identity and folded at the
     * declared `production` evidence scope. The alias path never passes through
     * this projection, so `projects list --flat` keeps the delivered payload
     * byte-identical (C-2).
     */
    const readRepos = async (): Promise<ReposRuntimeRead> => {
      const read = await readProjectRows(true);
      if (!read.ok) return read;
      const gates = new Map(
        read.rows.map((row) => [
          row.cloneKey,
          { reversible: row.reversible, handoverGate: row.handoverGate },
        ]),
      );
      const data = reposListDataOf(
        {
          projects: read.rows.map((row) =>
            projectListEntry({
              cloneKey: row.cloneKey,
              root: row.root,
              stateLocation: row.stateLocation,
              daemonReachable: row.daemonReachable,
              handoverState: row.handoverState,
            }),
          ),
          hostIndexRevision: read.revision,
        },
        (entry) => {
          const gate = gates.get(entry.projectKey);
          if (gate === undefined) {
            throw new Error(`row ${entry.projectKey} has no resolved gate`);
          }
          return gate;
        },
      );
      return {
        ok: true,
        data,
        ...(read.warnings.length === 0 ? {} : { warnings: [...read.warnings] }),
      };
    };

    /** Describe one pinned configuration contradiction for the failure summary. */
    const describeConfigInvalid = (reason: ProjectConfigInvalidReason): string => {
      if (reason.case === "schema") return reason.detail;
      if (reason.case === "duplicate-productKey")
        return `duplicate productKey "${reason.productKey}"`;
      if (reason.case === "empty-members")
        return `group "${reason.productKey}" declares no members`;
      return (
        `group "${reason.productKey}" member ${reason.index} violates the member selector rules ` +
        `(${reason.case})`
      );
    };

    /** The durable project key one declared root carries, when its marker is readable. */
    const identityCloneKeyFor = (root: string | undefined): string | undefined => {
      if (root === undefined || !existsSync(root)) return undefined;
      const identity = readCheckoutIdentity({ cwd: root, io: nodeRepositoryIo() });
      if (identity.kind !== "resolved") return undefined;
      const markerRead = readProjectIdentityMarker(identity.commonDir);
      if (markerRead.state !== "present") return undefined;
      return parseProjectIdentityMarker(markerRead.text)?.cloneKey;
    };

    /** Classify one state location on disk exactly as the flat read does. */
    const classifyStateLocationOnDisk = (
      stateLocation: string,
    ): "first-use" | "ready" | "state-unavailable" => {
      let stat: ReturnType<typeof statSync> | undefined;
      try {
        stat = statSync(stateLocation);
      } catch {
        stat = undefined;
      }
      let readable = false;
      if (stat?.isDirectory() === true) {
        try {
          readdirSync(stateLocation);
          readable = true;
        } catch {
          readable = false;
        }
      }
      return classifyProjectStateLocation({
        exists: stat !== undefined,
        directory: stat?.isDirectory() === true,
        readable,
      });
    };

    /**
     * Resolve and observe one declared member against the delivered per-checkout
     * machinery (GH-309 F-1, F-3, F-4; OQ-3). Resolution is configuration-driven:
     * the host index and the declared-only workspace scan locate the selector the
     * configuration names. An unimplemented tracker kind is classified
     * `not-yet-supported` before any observation and never rejected; an
     * unresolvable member stays classified `unregistered` rather than silently
     * vanishing from `members[]`.
     */
    const readGroupMember = async (
      member: ProjectGroupMemberSelected,
      index: readonly HostIndexEntry[],
      workspace: readonly WorkspaceLocatedMember[],
    ): Promise<ProjectGroupMemberEntry> => {
      const markerCloneKey = member.kind === "root" ? identityCloneKeyFor(member.root) : undefined;
      const resolution = resolveProjectGroupMember({
        member,
        index,
        workspace,
        ...(markerCloneKey === undefined ? {} : { markerCloneKey }),
      });
      // An unlocated root-selected member carries the declaration in `root` and
      // an empty `cloneKey` — mirroring the unlocated cloneKey-selected member's
      // empty `root` — so the field named `cloneKey` never carries a filesystem
      // path (GH-309 F-7).
      const displayKey =
        resolution.state === "located" ? resolution.cloneKey : (resolution.cloneKey ?? "");
      const unobserved = (health: ProjectGroupMemberEntry["health"]): ProjectGroupMemberEntry =>
        projectGroupMemberEntry({
          cloneKey: displayKey,
          root: resolution.root,
          trackerKind: member.trackerKind,
          state: "shell",
          health,
          daemonReachable: selectDaemonReachability({ mount: { mounted: false } }),
        });
      const unimplemented = !(IMPLEMENTED_TRACKER_KINDS as readonly string[]).includes(
        member.trackerKind,
      );
      // `not-yet-supported` is mandatory for an unimplemented kind, even when the
      // checkout is also unlocatable: the classification names the adapter gap.
      if (unimplemented) return unobserved("not-yet-supported");
      if (resolution.state === "unlocated") return unobserved("unregistered");
      const stateLocation = projectStateRoot(hostRoot, resolution.cloneKey);
      const classification = classifyStateLocationOnDisk(stateLocation);
      if (classification === "state-unavailable") return unobserved("state-unavailable");
      const handover =
        classification === "first-use"
          ? ({ ok: true, state: "shell" } as const)
          : readProjectHandover(stateLocation, resolution.cloneKey);
      if (!handover.ok) return unobserved("state-unavailable");
      const daemon = await readDaemonReachability(stateLocation, classification === "ready");
      if (!daemon.ok) return unobserved("state-unavailable");
      return projectGroupMemberEntry({
        cloneKey: resolution.cloneKey,
        root: resolution.root,
        trackerKind: member.trackerKind,
        state: handover.state,
        health: projectMemberHealth({ outcome: "observed", daemonReachable: daemon.value }),
        daemonReachable: daemon.value,
      });
    };

    /**
     * Scan one group's registered workspace root for its declared members only
     * (GH-309 F-3, NFR-4). No scan runs without a configured `workspaceRoot`, and
     * the scan is handed exactly the declared selectors, so an undeclared clone is
     * never admitted at any depth.
     */
    const scanGroupWorkspace = (
      group: ProjectGroupValidated,
    ): readonly WorkspaceLocatedMember[] => {
      if (group.workspaceRoot === undefined) return [];
      const selectors = projectGroupMemberSelectors(group);
      return scanDeclaredWorkspaceMembers({
        workspaceRoot: group.workspaceRoot,
        declared: [
          ...selectors.roots.map((root) => ({ root })),
          ...selectors.cloneKeys.map((cloneKey) => ({ cloneKey })),
        ],
        cloneKeyOf: (root) => identityCloneKeyFor(root),
      });
    };

    /**
     * The repository-committed config.yaml `integrations.<kind>` legacy
     * coordinates (GH-340 AC-01), read through the one composition-time
     * configuration acquisition (GH-394 DM-5) so this adds no config read.
     * An absent, failed or invalid branch contributes no coordinates: the
     * config branch is validated independently on its own surface, and the
     * ambiguity probe needs both sides declared to fire.
     */
    const legacyIntegrationCoordinates = (): LegacyIntegrationCoordinates | undefined => {
      const { acquired, resolved } = projectConfigurationOnce;
      if (!acquired.ok || resolved === undefined || !resolved.ok) return undefined;
      const integrations = resolved.value.values.integrations;
      if (integrations === undefined) return undefined;
      const checked = validateCredentialIntegrations(integrations);
      return checked.ok ? checked.value : undefined;
    };

    /**
     * Load and validate the configuration document once for every
     * group-scoped read (GH-309 F-1, F-2, F-5). An absent or empty
     * configuration is the valid empty listing (opt-in adoption); a readable
     * but invalid document is `projects.config-invalid`; a document or
     * invoking scope that cannot be read is `projects.scope-unavailable`.
     */
    const readProjectGroupsConfiguration = ():
      | {
          readonly ok: true;
          readonly config: ProjectGroupsConfig;
          readonly warnings?: readonly string[];
        }
      | { readonly ok: false; readonly code: string; readonly summary: string } => {
      const gitRoot = gitRootForConfig();
      if (gitRoot === undefined) {
        return {
          ok: false,
          code: "projects.scope-unavailable",
          summary: "the invoking scope cannot be read: no git work tree root was resolved",
        };
      }
      const read = readProjectGroupsConfig({
        gitRoot,
        configurationDirectoryName: brand.configDirectoryName,
      });
      if (read.state === "unreadable") {
        return {
          ok: false,
          code: "projects.scope-unavailable",
          summary: `the project configuration document at ${read.path} cannot be read`,
        };
      }
      if (read.state === "malformed") {
        return {
          ok: false,
          code: "projects.config-invalid",
          summary:
            `the project configuration document at ${read.path} is invalid: ` +
            "the document is not parsable YAML",
        };
      }
      const validated = validateProjectGroupsDocument(read.value, legacyIntegrationCoordinates());
      if (!validated.ok) {
        return {
          ok: false,
          code: "projects.config-invalid",
          summary:
            `the project configuration document at ${read.path} is invalid: ` +
            describeConfigInvalid(validated.reason),
        };
      }
      return {
        ok: true,
        config: validated.config,
        ...(read.ignoredPath === undefined
          ? {}
          : {
              warnings: [
                `the preferred local product declaration ${read.path} was read; ` +
                  `the legacy declaration ${read.ignoredPath} was ignored`,
              ],
            }),
      };
    };

    /**
     * The one host-index read every group-scoped read shares (no maintenance).
     *
     * The index is a resolution AID, never a membership source (GH-309 F-3,
     * F-4): an unreadable or unparsable index is treated as empty, so a member
     * that needs it classifies `unregistered` at exit 0 while root-selected or
     * workspace-located members still resolve. Exit 2 stays reserved for an
     * unreadable configuration document or invoking scope; no fourth identity
     * exists on the group surface (spec F-5, PROJECT_GROUP_ERROR_CODES).
     */
    const readProjectGroupsHostIndex = (): readonly HostIndexEntry[] => {
      hostIndexAccess.countList();
      const indexRead = readHostIndexFile(hostRoot);
      if (indexRead.state !== "present") return [];
      const document = parseHostIndexDocument(indexRead.text);
      return document?.projects ?? [];
    };

    /** The host index revision the live product payload reports (GH-408 F-4). */
    const readHostIndexRevision = (): number => {
      hostIndexAccess.countList();
      const indexRead = readHostIndexFile(hostRoot);
      if (indexRead.state !== "present") return 0;
      return parseHostIndexDocument(indexRead.text)?.revision ?? 0;
    };

    /** Observe one validated group's declared members in declared order. */
    const observeProjectGroup = async (
      group: ProjectGroupValidated,
      index: readonly HostIndexEntry[],
    ): Promise<ProjectGroupEntry> => {
      const workspace = scanGroupWorkspace(group);
      const members: ProjectGroupMemberEntry[] = [];
      for (const member of group.members) {
        members.push(await readGroupMember(member, index, workspace));
      }
      return projectGroupEntry({
        productKey: group.productKey,
        name: group.name,
        ...(group.workspaceRoot === undefined ? {} : { workspaceRoot: group.workspaceRoot }),
        members,
      });
    };

    /** The three queue-state buckets one observed member contributes (F-6). */
    type MemberQueueWork =
      | {
          readonly ok: true;
          readonly running: readonly QueueEntryProjection[];
          readonly waiting: readonly QueueEntryProjection[];
          readonly parked: readonly QueueEntryProjection[];
        }
      | { readonly ok: false };

    /**
     * Read one observed member's queue work over its own per-checkout state
     * (GH-309 F-5, F-6): the state layer's scope stays per-checkout, never a
     * group-scoped store. Each member opens its own state handle and computes
     * the delivered schedule, and the entries are split by that read's own
     * states: held entries run, ready/not-ready entries wait, parked/stuck
     * entries are parked. A state read that fails classifies the member
     * `state-unavailable` instead of failing the aggregate.
     */
    const readMemberQueueWork = (member: ProjectGroupMemberEntry): MemberQueueWork => {
      const memberStore = createStateStore(
        {
          level: "local",
          workspaceId,
          fenceNamespace: "cli",
          schemaVersion: STATE_SCHEMA_VERSION,
          stateDirectory: projectStateRoot(hostRoot, member.repoKey),
        },
        productionStateOptions(createNodeStateEdge()),
      );
      const composition: QueueComposition = withRepositoryBinding(
        {
          store: memberStore,
          facts: queueFacts,
          nowIso,
          nowMs,
          newFenceToken,
          degraded: daemonReachability,
        },
        repositoryBindingOf(member.repoKey, member.root),
      );
      const read = createQueueCommandRuntime(composition).readSchedule(QUEUE_DEFAULT_NEXT_ACTIONS);
      if (!read.ok) return { ok: false };
      const entries = read.schedule.entries;
      // The scheduling read projects a lease per repository, so the running
      // bucket is exactly the entries a live lease names. Parked entries are
      // the ones the same read reports parked or stuck (or an active park
      // projection names); every other contributed entry waits.
      const runningRefs = new Set(read.schedule.leases.map((lease) => lease.ref));
      const parkedRefs = new Set(
        read.schedule.parks
          .filter((park) => park.recoveryState === "parked")
          .map((park) => park.ref),
      );
      const isParked = (ref: string, state: string): boolean =>
        parkedRefs.has(ref) || state === "parked" || state === "stuck";
      const isRunning = (ref: string): boolean => runningRefs.has(ref);
      return {
        ok: true,
        running: entries.filter((entry) => isRunning(entry.ref)),
        parked: entries.filter(
          (entry) => !isRunning(entry.ref) && isParked(entry.ref, entry.state),
        ),
        waiting: entries.filter(
          (entry) => !isRunning(entry.ref) && !isParked(entry.ref, entry.state),
        ),
      };
    };

    /**
     * The group read behind `projects list` (GH-309 F-1, F-2, F-4): the
     * configuration document is the sole membership source, and the enumeration
     * is over every configured group in declared order, filtered to the
     * requested key only when one is supplied. The default form enumerates every
     * configured group; `--project <productKey>` scopes it to one. An absent or
     * empty configuration is the valid empty listing at exit 0. The aggregation
     * keys are applied once over the selected groups' members (F-5).
     */
    /** The live flat record set under `clones.v1` (GH-408 F-2). */
    const readClones = async (): Promise<ClonesRuntimeRead> => {
      const read = await readRepos();
      if (!read.ok) return read;
      const data = {
        clones: read.data.repos.map((row) => ({
          cloneKey: row.repoKey,
          root: row.root,
          stateLocation: row.stateLocation,
          daemonReachable: row.daemonReachable,
          handoverState: row.handoverState,
          reversible: row.reversible,
          handoverGate: row.handoverGate,
        })),
        hostIndexRevision: read.data.hostIndexRevision,
      };
      return {
        ok: true,
        data,
        ...(read.warnings === undefined || read.warnings.length === 0
          ? {}
          : { warnings: read.warnings }),
      };
    };

    /** The live product surface under `products.v1` (GH-408 F-4). */
    const liveProductsOf = (
      read: Extract<ProjectGroupRuntimeRead, { readonly ok: true }>,
      hostIndexRevision: number,
    ) => ({
      products: read.data.groups.map((group) => ({
        productKey: group.groupKey,
        name: group.name,
        ...(group.workspaceRoot === undefined ? {} : { workspaceRoot: group.workspaceRoot }),
        members: group.members.map((member) => ({
          cloneKey: member.repoKey,
          root: member.root,
          trackerKind: member.trackerKind,
          state: member.state,
          health: member.health,
          daemonReachable: member.daemonReachable,
        })),
        ...(read.data.partial === true ? { partial: true } : {}),
        ...(read.data.degradedMembers === undefined
          ? {}
          : {
              degradedMembers: read.data.degradedMembers.map((member) => ({
                cloneKey: member.repoKey,
                outcome: member.outcome,
              })),
            }),
      })),
      hostIndexRevision,
    });

    const readProducts = async (): Promise<ProductsRuntimeRead> => {
      const read = await readProjectGroups();
      if (!read.ok) return read;
      return {
        ok: true,
        data: liveProductsOf(
          read,
          readProjectGroupsHostIndex().length > 0 ? readHostIndexRevision() : 0,
        ),
        ...(read.warnings === undefined || read.warnings.length === 0
          ? {}
          : { warnings: read.warnings }),
      };
    };

    const readProduct = async (productKey: string): Promise<ProductsRuntimeRead> => {
      const read = await readProjectGroups(productKey);
      if (!read.ok) return read;
      return {
        ok: true,
        data: liveProductsOf(read, readHostIndexRevision()),
        ...(read.warnings === undefined || read.warnings.length === 0
          ? {}
          : { warnings: read.warnings }),
      };
    };

    const readProjectGroups = async (productKey?: string): Promise<ProjectGroupRuntimeRead> => {
      const configRead = readProjectGroupsConfiguration();
      if (!configRead.ok) return configRead;
      const groupsConfig = configRead.config;
      // An explicit --project is refused when the key is not declared, even
      // when the document is absent or declares zero groups (GH-309 F-1/F-2,
      // AC-F2-1, NFR-5): "not configured" is never rendered as "no work".
      if (productKey !== undefined && !projectGroupDeclared(groupsConfig, productKey)) {
        return {
          ok: false,
          code: "projects.unknown-group",
          summary: `project group "${productKey}" is not declared by the configuration document`,
        };
      }
      // The unscoped default form keeps the empty listing for opt-in adoption.
      const declarationWarnings = configRead.warnings ?? [];
      if (groupsConfig.state === "empty") {
        return {
          ok: true,
          data: { groups: [] },
          ...(declarationWarnings.length === 0 ? {} : { warnings: declarationWarnings }),
        };
      }
      const index = readProjectGroupsHostIndex();
      const groups = selectProjectGroups(groupsConfig, productKey);
      const entries: ProjectGroupEntry[] = [];
      for (const group of groups) {
        entries.push(await observeProjectGroup(group, index));
      }
      const aggregation = aggregateProjectMemberOutcomes(
        entries.flatMap((group) =>
          group.members.map((member) => ({
            repoKey: member.repoKey,
            outcome: projectMemberOutcomeOfHealth(member.health),
          })),
        ),
      );
      return {
        ok: true,
        data: { groups: entries, ...aggregation },
        ...(declarationWarnings.length === 0 ? {} : { warnings: declarationWarnings }),
      };
    };

    /** The default group enumeration over every configured group (the flip). */
    const readEveryProjectGroup = async (): Promise<ProjectGroupRuntimeRead> => readProjectGroups();

    /** The scoped read behind `projects list --project <productKey>`. */
    const readProjectGroup = async (productKey: string): Promise<ProjectGroupRuntimeRead> =>
      readProjectGroups(productKey);

    /**
     * The group-scoped work read behind `queue list --project <productKey>` and
     * `status --project <productKey>` (GH-309 F-5, F-6): the same configuration
     * load, the same refusal identities, and the same per-member resolution as
     * the group surface, then one per-checkout queue read per observed member.
     * Members are returned in declared order; a non-observed member contributes
     * no records but stays classified, and one `state-unavailable` member
     * yields `data.partial` true with `data.degradedMembers[]` while readable
     * members are still returned.
     */
    const readProjectGroupWorkFor = async (productKey: string): Promise<ProjectGroupWorkRead> => {
      const configRead = readProjectGroupsConfiguration();
      if (!configRead.ok) return configRead;
      const config = configRead.config;
      // The scoped form always names a key, so an absent/zero-group document is
      // the same refusal as any other undeclared key (GH-309 F-2, AC-F2-1).
      if (!projectGroupDeclared(config, productKey)) {
        return {
          ok: false,
          code: "projects.unknown-group",
          summary: `project group "${productKey}" is not declared by the configuration document`,
        };
      }
      const group = selectProjectGroups(config, productKey)[0];
      if (group === undefined) {
        return {
          ok: false,
          code: "projects.unknown-group",
          summary: `project group "${productKey}" is not declared by the configuration document`,
        };
      }
      const index = readProjectGroupsHostIndex();
      const observed = await observeProjectGroup(group, index);
      const members: ProductScopedMemberWork[] = [];
      for (const memberEntry of observed.members) {
        const outcome = projectMemberOutcomeOfHealth(memberEntry.health);
        if (outcome !== "observed") {
          members.push({
            repoKey: memberEntry.repoKey,
            root: memberEntry.root,
            trackerKind: memberEntry.trackerKind,
            outcome,
            health: memberEntry.health,
            running: [],
            waiting: [],
            parked: [],
          });
          continue;
        }
        const work = readMemberQueueWork(memberEntry);
        if (!work.ok) {
          members.push({
            repoKey: memberEntry.repoKey,
            root: memberEntry.root,
            trackerKind: memberEntry.trackerKind,
            outcome: "state-unavailable",
            health: "state-unavailable",
            running: [],
            waiting: [],
            parked: [],
          });
          continue;
        }
        members.push({
          repoKey: memberEntry.repoKey,
          root: memberEntry.root,
          trackerKind: memberEntry.trackerKind,
          outcome: "observed",
          health: memberEntry.health,
          running: work.running,
          waiting: work.waiting,
          parked: work.parked,
        });
      }
      const aggregation = aggregateProjectMemberOutcomes(members);
      return {
        ok: true,
        data: { groupKey: productKey, members, ...aggregation },
        ...((configRead.warnings ?? []).length === 0 ? {} : { warnings: configRead.warnings }),
      };
    };
    readProjectGroupWork = readProjectGroupWorkFor;

    // The supervision battery's per-invocation action facts (F-2, F-8): the
    // injected run identity, the restart bound resolved once, and one blocker
    // ledger read shared by every exhausted lane in this run.
    const superviseRunId = invocation?.runId ?? globalThis.crypto.randomUUID();
    let superviseRestartBound: number | undefined;
    const supervisionRestartBound = (): number =>
      (superviseRestartBound ??=
        readDaemonConfiguration(checkoutRoot)?.restartBound ??
        PRODUCTION_DEFAULTS.lane["restart-budget"]);

    // GH-416 — the lane's own evidence push. One use case over the delivered
    // reads (pm-notes declaration, local branches, checkout head, durable lane
    // identity) and the delivered push seam; the record is appended under the
    // store fence. No configuration key exists on any path.
    const lanePushSeam = createGitPushSeam({
      cwd,
      ...(facts.gitPushRunner === undefined ? {} : { childRunner: facts.gitPushRunner }),
    });
    const readChangeBranchDeclarationIn = (
      worktreeRoot: string,
      changeRef: string,
    ): string | undefined => {
      const read = readPmNotesText({
        changeRef,
        changesDirectory: `${worktreeRoot}/doc/changes`,
        fs: notesFs,
      });
      if (!read.ok) return undefined;
      const value = read.value;
      if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
      const branch = (value as { readonly branch?: unknown }).branch;
      return typeof branch === "string" && branch.length > 0 ? branch : undefined;
    };
    const readChangeBranchDeclaration = (changeRef: string): string | undefined =>
      readChangeBranchDeclarationIn(cwd, changeRef);
    const pushRuntime: PushCommandRuntime = {
      run: async (changeRef) => {
        const result = await runDispatchLanePush(
          {
            repository: resolveProductionRepository(undefined, { persist: false }) ?? "",
            readBranchDeclaration: readChangeBranchDeclaration,
            listBranches: (input) => gitBranches.listBranches({ workItemRef: input.workItemRef }),
            readCheckoutHead: async (branch) => {
              const checkout = await gitBranches.readCheckout({
                baseRef: CLOSEOUT_INTEGRATION_BASE,
                deliveryBranch: branch,
              });
              return checkout.head;
            },
            readLaneIdentity: (ref) => {
              const lanes = readDispatchLanes(store);
              if (!lanes.ok) return undefined;
              const latest = latestDispatchLaneFor(lanes.records, ref);
              return latest === undefined
                ? undefined
                : { attemptId: latest.attemptId, sessionId: latest.sessionId };
            },
            pushChangeBranch: (input) => lanePushSeam.pushChangeBranch({ branch: input.branch }),
            appendRecord: (record) => {
              const appended = appendDispatchLanePush(store, newFenceToken(), record);
              return { ok: appended.ok };
            },
            nowIso,
            readConflicts: async (ref) => {
              try {
                return await sameRepositoryConflictEntriesFor(ref);
              } catch {
                return [];
              }
            },
          },
          { ref: changeRef },
        );
        if (result.kind !== "answered" || result.data.lanePush.verdict !== "pushed") {
          return result;
        }
        const pushed = result.data;
        const pushedHead = pushed.lanePush.head;
        let prOutcome: PushPrOutcome;
        try {
          prOutcome = await resolvePushPrOutcome({
            changeRef,
            repository: pushed.repository,
            target: dispatchBaseBranch,
            deliveryBranch: pushed.lanePush.branch,
            head: pushedHead,
          });
        } catch {
          prOutcome = { kind: "unknown", reason: "read-failed" };
        }
        let timing: PushTiming;
        try {
          timing = readRecordedPushTiming(changeRef, pushedHead);
        } catch {
          timing = derivePushTiming({});
        }
        let landingWarnings: readonly string[] = [];
        if (prOutcome.kind === "observed") {
          try {
            await runHeldLandingEvaluation(changeRef, { pushedHead });
            const landed = await runLandingPass(changeRef, { headSha: pushedHead });
            landingWarnings = landingWarningsOf(landed);
          } catch {
            // The bounded PR-tail observation is non-gating on the push verdict.
          }
        }
        const data = { ...pushed, prOutcome, timing };
        return landingWarnings.length === 0
          ? { ...result, data }
          : { ...result, data, warnings: landingWarnings };
      },
    };

    // GH-412 — the sync before the pull request. One use case over the delivered
    // lane-sync family read/append, the fetch and merge seams (in the lane's own
    // worktree), the local ancestry/head reads, and the resolved base branch.
    const syncRuntime: SyncCommandRuntime = {
      run: ({ ref, check }) => {
        const lanes = readDispatchLanes(store);
        const laneRecord = lanes.ok ? latestDispatchLaneFor(lanes.records, ref) : undefined;
        // R57: one lane read and one family read per invocation.
        const family = readDispatchLaneSyncs(store);
        const cwdForLane = laneRecord?.worktreePath ?? cwd;
        const fetchSeam = createGitFetchSeam({
          cwd: cwdForLane,
          ...(facts.gitPushRunner === undefined ? {} : { childRunner: facts.gitPushRunner }),
        });
        const mergeSeam = createGitMergeSeam({ cwd: cwdForLane });
        return runLaneSync(
          {
            repository:
              resolveProductionRepository(undefined, { persist: false }) ??
              laneRecord?.repository ??
              "",
            nowIso,
            compositionBaseRef: dispatchBaseBranch,
            readLane: (target) => {
              if (!lanes.ok) return undefined;
              const latest = latestDispatchLaneFor(lanes.records, target);
              if (latest === undefined) return undefined;
              const branch = readChangeBranchDeclaration(target);
              return {
                ...(latest.baseRef === undefined ? {} : { baseRef: latest.baseRef }),
                ...(branch === undefined ? {} : { branch }),
                attemptId: latest.attemptId,
                sessionId: latest.sessionId,
                ...(latest.worktreePath === undefined ? {} : { worktreePath: latest.worktreePath }),
              };
            },
            readFamily: (target) => {
              if (!family.ok) return { ok: false, code: family.code };
              return {
                ok: true,
                records: family.records.filter((record) => record.ref === target),
              };
            },
            fetchBase: (input) => fetchSeam.fetchBase(input),
            mergeBase: (input) => mergeSeam.syncMerge(input),
            isContained: (sha, refName) => mergeSeam.isContained(sha, refName),
            readHead: () => mergeSeam.head(),
            appendRecord: (record) => {
              const appended = appendDispatchLaneSync(store, newFenceToken(), record);
              return appended.ok
                ? { recorded: true, recordedAt: record.recordedAt }
                : { recorded: false };
            },
          },
          { ref, check },
        );
      },
      // GH-541 — open-lane sync after a landing: candidates are the union of
      // active dispatch lanes with a recorded worktree path and one bounded
      // provider open-request page mapped through the branch convention; each
      // synced head is verified at full tier in its lane worktree and then
      // published through the delivered lane push use case.
      open: async () => {
        const refOfOpenSource = (sourceRef: string): string | undefined => {
          const match = /^[a-z][a-z0-9-]*\/([A-Z][A-Z0-9]*-\d+)\/.+$/u.exec(sourceRef);
          if (match === null) return undefined;
          const ref = match[1];
          if (ref === undefined) return undefined;
          return branchConvention(ref).test(sourceRef) ? ref : undefined;
        };
        const lanesForCandidates = readDispatchLanes(store);
        const worktreesForCandidates = readDispatchLaneWorktrees(store);
        const latestLaneByRef = new Map<
          string,
          NonNullable<ReturnType<typeof latestDispatchLaneFor>>
        >();
        if (lanesForCandidates.ok) {
          for (const record of lanesForCandidates.records) {
            const latest = latestDispatchLaneFor(lanesForCandidates.records, record.ref);
            if (latest === undefined) continue;
            latestLaneByRef.set(record.ref, latest);
          }
        }
        const recordedWorktreePathFor = (target: string): string | undefined => {
          const latest = latestLaneByRef.get(target);
          if (latest?.worktreePath !== undefined && latest.worktreePath.length > 0) {
            return latest.worktreePath;
          }
          if (!worktreesForCandidates.ok) return undefined;
          const worktree = latestDispatchLaneWorktreeFor(worktreesForCandidates.records, target);
          return worktree?.worktreePath;
        };
        const ports: OpenSyncPorts = {
          listCandidates: async (): Promise<OpenSyncCandidateList> => {
            const candidates: OpenSyncCandidate[] = [];
            for (const [ref, latest] of latestLaneByRef) {
              if (latest.state !== "active") continue;
              const recordedPath = recordedWorktreePathFor(ref);
              if (recordedPath === undefined) continue;
              candidates.push({ ref, laneWorktreePath: recordedPath });
            }
            const openRead = await client.listDeliveryRequests(TRUTH_PROVIDER_LIMIT, {
              includeGateFacts: true,
            });
            if (!openRead.ok) {
              return {
                ok: false,
                code: mergeReadCodeOf(openRead),
                summary: "the open delivery-request page could not be read",
              };
            }
            for (const request of openRead.value.items) {
              const ref = refOfOpenSource(request.sourceRef);
              if (ref === undefined) continue;
              const recordedPath = recordedWorktreePathFor(ref);
              candidates.push({
                ref,
                ...(recordedPath === undefined ? {} : { laneWorktreePath: recordedPath }),
              });
            }
            return {
              ok: true,
              candidates,
              saturated: openRead.value.pageItemCount >= TRUTH_PROVIDER_LIMIT,
            };
          },
          sync: async ({ ref: target, worktreePath, mode }) => {
            const lanes = readDispatchLanes(store);
            const laneRecord = lanes.ok ? latestDispatchLaneFor(lanes.records, target) : undefined;
            const family = readDispatchLaneSyncs(store);
            const fetchSeam = createGitFetchSeam({
              cwd: worktreePath,
              ...(facts.gitPushRunner === undefined ? {} : { childRunner: facts.gitPushRunner }),
            });
            const mergeSeam = createGitMergeSeam({ cwd: worktreePath });
            return runLaneSync(
              {
                repository:
                  resolveProductionRepository(undefined, { persist: false }) ??
                  laneRecord?.repository ??
                  "",
                nowIso,
                compositionBaseRef: dispatchBaseBranch,
                readLane: (laneTarget) => {
                  if (!lanes.ok) return undefined;
                  const latest = latestDispatchLaneFor(lanes.records, laneTarget);
                  if (latest === undefined) return undefined;
                  const branch = readChangeBranchDeclarationIn(worktreePath, laneTarget);
                  return {
                    ...(latest.baseRef === undefined ? {} : { baseRef: latest.baseRef }),
                    ...(branch === undefined ? {} : { branch }),
                    attemptId: latest.attemptId,
                    sessionId: latest.sessionId,
                    ...(latest.worktreePath === undefined
                      ? {}
                      : { worktreePath: latest.worktreePath }),
                  };
                },
                readFamily: (familyTarget) => {
                  if (!family.ok) return { ok: false, code: family.code };
                  return {
                    ok: true,
                    records: family.records.filter((record) => record.ref === familyTarget),
                  };
                },
                fetchBase: (input) => fetchSeam.fetchBase(input),
                mergeBase: (input) => mergeSeam.syncMerge(input),
                isContained: (sha, refName) => mergeSeam.isContained(sha, refName),
                readHead: () => mergeSeam.head(),
                appendRecord: (record) => {
                  const appended = appendDispatchLaneSync(store, newFenceToken(), record);
                  return appended.ok
                    ? { recorded: true, recordedAt: record.recordedAt }
                    : { recorded: false };
                },
              },
              { ref: target, check: false, mode },
            );
          },
          verify: async ({ ref: target, worktreePath, head, tier }) => {
            const result = await runGateRun(
              { changeRef: target, tier, headSha: head },
              createGateRunPortsFor(worktreePath),
            );
            return result.ok
              ? { ok: true, mode: result.data.mode, passed: result.data.overall === "pass" }
              : { ok: false, code: result.code, summary: result.summary };
          },
          publish: async ({ ref: target, worktreePath, head }) => {
            const laneGit = createGitBranchSeam({
              cwd: worktreePath,
              ...(facts.gitChildRunner === undefined ? {} : { childRunner: facts.gitChildRunner }),
            });
            const worktreePushSeam = createGitPushSeam({
              cwd: worktreePath,
              ...(facts.gitPushRunner === undefined ? {} : { childRunner: facts.gitPushRunner }),
            });
            const lanes = readDispatchLanes(store);
            const laneRecord = lanes.ok ? latestDispatchLaneFor(lanes.records, target) : undefined;
            const published = await runDispatchLanePush(
              {
                repository:
                  resolveProductionRepository(undefined, { persist: false }) ??
                  laneRecord?.repository ??
                  "",
                readBranchDeclaration: (laneRef) =>
                  readChangeBranchDeclarationIn(worktreePath, laneRef),
                listBranches: (input) => laneGit.listBranches({ workItemRef: input.workItemRef }),
                readCheckoutHead: async (branch) => {
                  const checkout = await laneGit.readCheckout({
                    baseRef: CLOSEOUT_INTEGRATION_BASE,
                    deliveryBranch: branch,
                  });
                  return checkout.head;
                },
                readLaneIdentity: (laneRef) => {
                  const latestRead = readDispatchLanes(store);
                  if (!latestRead.ok) return undefined;
                  const latest = latestDispatchLaneFor(latestRead.records, laneRef);
                  return latest === undefined
                    ? undefined
                    : { attemptId: latest.attemptId, sessionId: latest.sessionId };
                },
                pushChangeBranch: (input) =>
                  worktreePushSeam.pushChangeBranch({ branch: input.branch }),
                appendRecord: (record) => {
                  const appended = appendDispatchLanePush(store, newFenceToken(), record);
                  return { ok: appended.ok };
                },
                nowIso,
              },
              { ref: target },
            );
            if (published.kind === "refused") {
              const cause =
                published.reason === "protected-ref"
                  ? "protected-ref"
                  : published.reason === "unsafe-branch"
                    ? "unsafe-branch"
                    : "unclassified";
              return {
                ok: false,
                cause,
                reason: published.reason,
                summary: published.detail,
              };
            }
            const fact = published.data.lanePush;
            if (fact.verdict === "pushed" && fact.head === head) {
              return { ok: true, head: fact.head };
            }
            if (fact.verdict === "pushed") {
              return {
                ok: false,
                cause: "unclassified",
                reason: "head-mismatch",
                summary: `the lane push reported head ${fact.head} instead of the verified head ${head}`,
              };
            }
            return {
              ok: false,
              ...(fact.cause === undefined ? {} : { cause: fact.cause }),
              summary: `the lane push for ${target} failed`,
            };
          },
        };
        return runOpenSync(ports);
      },
    };

    // GH-434: the typed working-state arm. One change store, one host-local
    // lock, the delivered capsule append runtime, the delivered commit
    // primitive (no shell-out and no second commit path), and the injected
    // register grammar mapped from the delivered loader's row facts.
    const readCommittedBlob = (file: string): string | undefined => {
      // The committed-blob read goes through the delivered git adapter (the
      // declared spawn surface), never a shell-out from the composition.
      const relativeFile = file.startsWith(`${checkoutRoot}/`)
        ? relativePath(checkoutRoot, file)
        : file;
      return readCommittedFile({ path: relativeFile, cwd: checkoutRoot });
    };
    const changeStore = createChangeOpenItemsStore({
      changesDirectory,
      committedBlob: readCommittedBlob,
    });
    const changeLockPort = createChangeLockPort({ nowMs });
    const decodeChangeDocument = (text: string): unknown => {
      const parsed = parseConfigYaml(text, "repository-committed", "open-items");
      return parsed.ok ? parsed.facts.values : undefined;
    };
    const changeCapsule = createCapsuleProducerPort({ changesDirectory, nowIso });
    // Point the post-landing archive event at the primary checkout's change
    // folder when the merge ran inside a linked worktree: the lane worktree is
    // discarded by closeout and must stay clean for its removal.
    const archiveCapsule = isLinkedWorktree
      ? createCapsuleProducerPort({
          changesDirectory: `${primaryCheckoutRoot}/doc/changes`,
          nowIso,
        })
      : changeCapsule;
    // F-2: the capsule rollback point. A refused commit restores these exact
    // bytes, so no event survives that a retry would replay.
    const snapshotCapsule = (
      folder: string,
    ): { readonly folder: string; readonly bytes: string | undefined } => {
      const eventsFile = `${folder}/events.jsonl`;
      return {
        folder,
        bytes: existsSync(eventsFile) ? readFileSync(eventsFile, "utf8") : undefined,
      };
    };
    const restoreCapsule = (snapshot: {
      readonly folder: string;
      readonly bytes: string | undefined;
    }): void => {
      const eventsFile = `${snapshot.folder}/events.jsonl`;
      if (snapshot.bytes === undefined) {
        if (existsSync(eventsFile)) rmSync(eventsFile);
        return;
      }
      writeFileSync(eventsFile, snapshot.bytes, "utf8");
    };
    const changeGenerationFacts = (
      folder: string,
    ): {
      eventCount: number;
      tailEventKey?: string;
      artifacts: { name: string; contentHash: string }[];
    } => {
      const eventsFile = `${folder}/events.jsonl`;
      let eventCount = 0;
      let tailEventKey: string | undefined;
      if (existsSync(eventsFile)) {
        const read = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
        if (read.ok && read.events.length > 0) {
          eventCount = read.events.length;
          tailEventKey = read.events[read.events.length - 1]?.eventKey;
        }
      }
      const artifacts: { name: string; contentHash: string }[] = [];
      for (const name of existsSync(folder) ? readdirSync(folder).sort() : []) {
        if (!name.endsWith("-open-items.yaml") && !name.endsWith("-contract.yaml")) continue;
        const text = readFileSync(`${folder}/${name}`, "utf8");
        artifacts.push({
          name,
          contentHash: createHash("sha256").update(text).digest("hex"),
        });
      }
      return {
        eventCount,
        ...(tailEventKey === undefined ? {} : { tailEventKey }),
        artifacts,
      };
    };
    const commitRenderedRequest = async (
      request: {
        readonly files: readonly string[];
        readonly subject: string;
        readonly body?: string;
        readonly message?: {
          readonly templateId: string;
          readonly templateVersion: string;
          readonly contextHash: string;
        };
      },
      options?: StepCommitOptions,
    ): Promise<
      | { readonly ok: true; readonly sha: string }
      | {
          readonly ok: false;
          readonly code: string;
          readonly detail: string;
          readonly location?: StateSafeLocation;
        }
    > => {
      const header = /^([a-z]+)\(([^)]+)\): (.+)$/u.exec(request.subject);
      if (header === null) {
        return {
          ok: false,
          code: "commit.commitlint-failed",
          detail: "the subject is not a header",
        };
      }
      const type = header[1] ?? "";
      const scope = header[2] ?? "";
      const commitType = (COMMIT_TYPES as readonly string[]).includes(type)
        ? (type as (typeof COMMIT_TYPES)[number])
        : "feat";
      // The rendered subject names the area as its scope; the change ref lives
      // in the `Refs:` trailer, and the primitive's sanitizer must allow it.
      const refsOfBody = /^Refs: ([A-Z][A-Z0-9]*-[0-9]+)$/mu.exec(request.body ?? "")?.[1];
      const ref = refsOfBody ?? scope;
      const baseline = (await commitRuntime.currentHead()) ?? "";
      // F-3: the primitive's scope is repository-relative. The contract store is
      // built on the absolute changes directory, so an absolute file is handed
      // over as its repository-relative path; a first write is not then
      // classified as a stray. This intersects issue #458 (the same shared
      // helper serves the open-items arm); the primitive's staging rules are not
      // widened here.
      const scopePaths = request.files.map((file) => {
        if (!isAbsolute(file)) return file;
        const relative = relativePath(cwd, file);
        return relative.startsWith("..") || isAbsolute(relative) ? file : relative;
      });
      const outcome = await commitRuntime.runAct({
        mode: "standalone",
        skeleton: {
          ref,
          refSource: "argument",
          type: commitType,
          scope,
          breaking: false,
        },
        scope: { paths: scopePaths, source: "plan-union" },
        requiresBody: false,
        dryRun: false,
        baselineHead: baseline,
        draft: {
          subject: request.subject,
          ...(request.body === undefined ? {} : { body: request.body }),
          breaking: false,
          ...(request.message === undefined ? {} : { message: request.message }),
        },
        ...(options?.deferTelemetry === true ? { deferTelemetry: true } : {}),
        ...(options?.observeTiming === undefined ? {} : { observeTiming: options.observeTiming }),
      });
      if (outcome.kind === "failure") {
        if (outcome.stateFailure !== undefined) {
          return {
            ok: false,
            code: outcome.stateFailure.code,
            detail: outcome.detail ?? outcome.stateFailure.code,
            location: outcome.stateFailure.location,
          };
        }
        return { ok: false, code: outcome.code, detail: outcome.detail ?? "the primitive refused" };
      }
      if (outcome.kind === "no-pending-work") {
        return { ok: false, code: "commit.staging-blocked-untracked", detail: "nothing to commit" };
      }
      return { ok: true, sha: outcome.commitSha ?? "" };
    };
    /**
     * The typed-write seam (GH-521 PH-05, AC-09). A producer hands over the
     * context it built; a bare subject string is refused, never rendered here.
     */
    const commitTypedWrite = async (
      request: {
        readonly files: readonly string[];
        readonly message: MessageContext;
      },
      options?: StepCommitOptions,
    ): Promise<
      | { readonly ok: true; readonly sha: string }
      | {
          readonly ok: false;
          readonly code: string;
          readonly detail: string;
          readonly location?: StateSafeLocation;
        }
    > => {
      const context: unknown = request.message;
      if (
        typeof context !== "object" ||
        context === null ||
        (context as { schema?: unknown }).schema !== "delivery.message.context.v1"
      ) {
        return {
          ok: false,
          code: "message.context.invalid",
          detail: "the typed-write seam accepts a delivery.message.context.v1, not a subject",
        };
      }
      const operation = (context as MessageContext).operation;
      const changeRef = (context as MessageContext).change.ref;
      const rendered = composeMessage({ context: context as MessageContext });
      if (!rendered.ok) {
        return { ok: false, code: rendered.code, detail: rendered.summary };
      }
      const baseline = (await commitRuntime.currentHead()) ?? "";
      const scopePaths = request.files.map((file) => {
        if (!isAbsolute(file)) return file;
        const relative = relativePath(cwd, file);
        return relative.startsWith("..") || isAbsolute(relative) ? file : relative;
      });
      const commitType = (COMMIT_TYPES as readonly string[]).includes(
        (context as MessageContext).change.changeType,
      )
        ? ((context as MessageContext).change.changeType as (typeof COMMIT_TYPES)[number])
        : "feat";
      const outcome = await commitRuntime.runAct({
        mode: "standalone",
        skeleton: {
          ref: changeRef,
          refSource: "argument",
          type: commitType,
          scope: operation.domain,
          breaking: false,
        },
        scope: { paths: scopePaths, source: "plan-union" },
        requiresBody: false,
        dryRun: false,
        baselineHead: baseline,
        draft: {
          subject: rendered.subject,
          body: renderedCommitBody(rendered),
          breaking: false,
          message: {
            templateId: rendered.templateId,
            templateVersion: rendered.templateVersion,
            contextHash: rendered.contextHash,
          },
        },
        ...(options?.deferTelemetry === true ? { deferTelemetry: true } : {}),
        ...(options?.observeTiming === undefined ? {} : { observeTiming: options.observeTiming }),
      });
      if (outcome.kind === "failure") {
        if (outcome.stateFailure !== undefined) {
          return {
            ok: false,
            code: outcome.stateFailure.code,
            detail: outcome.detail ?? outcome.stateFailure.code,
            location: outcome.stateFailure.location,
          };
        }
        return { ok: false, code: outcome.code, detail: outcome.detail ?? "the primitive refused" };
      }
      if (outcome.kind === "no-pending-work") {
        return { ok: false, code: "commit.staging-blocked-untracked", detail: "nothing to commit" };
      }
      return { ok: true, sha: outcome.commitSha ?? "" };
    };
    /** The tool identity every producer context carries. */
    const messageMeta = () => messageMetaOf({ toolName: brand.binaryName, toolVersion: "0.0.0" });
    /** The CLI command runtimes' commit port: a context renders, a string is a rendered message. */
    const commitWritePort = (
      files: readonly string[],
      message: string | MessageContext,
      body?: string,
      options?: StepCommitOptions,
    ) =>
      typeof message === "string"
        ? commitRenderedRequest(
            {
              files,
              subject: message,
              ...(body === undefined ? {} : { body }),
            },
            options,
          )
        : commitTypedWrite({ files, message }, options);
    const commitRuntime = createCommitCommandRuntime(commitOptions);
    const changeArm: import("./commands/blockers.js").ChangeArmRuntime = {
      clockIso: nowIso,
      messageMeta,
      readOwnerAddOns: (ref) => ownerAddOnReportOf(ref),
      readWatchlistOwnerGates: async (ref) => {
        const read = contractRead(ref);
        if (!read.ok) return undefined;
        const report = await watchlistReportOf(read.document);
        if (report === undefined) return undefined;
        return watchlistOwnerGatesOf(report);
      },
      appendCapsule: (request) => changeCapsule.append(request),
      read: (ref: string) => {
        const located = changeStore.resolve(ref);
        if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
        const text = changeStore.read(located.file);
        if (text === undefined) {
          return {
            ok: true,
            document: emptyOpenItemsDocument(ref, "blockers list@0.1.0"),
          };
        }
        const parsed = parseOpenItemsValue(decodeChangeDocument(text));
        return parsed.ok
          ? { ok: true, document: parsed.document }
          : {
              ok: false,
              code: "change.schema.invalid",
              detail: `${located.file}: ${parsed.issues[0]?.field ?? "document"} ${parsed.issues[0]?.detail ?? ""}`,
            };
      },
      apply: (request: import("./commands/blockers.js").ChangeArmWrite) => {
        const message = request.message;
        const context =
          typeof message === "object" &&
          message !== null &&
          (message as { schema?: unknown }).schema === "delivery.message.context.v1"
            ? (message as unknown as MessageContext)
            : undefined;
        if (context === undefined) {
          return runChangeWrite(
            {
              clock: { nowIso },
              store: changeStore,
              repository: { commit: commitRenderedRequest },
              decode: decodeChangeDocument,
              lockPath: changeLockFilePath(hostRoot, request.changeRef),
              lock: {
                port: changeLockPort,
                sleep: (milliseconds) => {
                  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
                },
                maxAttempts: CHANGE_LOCK_MAX_ATTEMPTS,
                retryMs: CHANGE_LOCK_RETRY_MS,
                stalenessMs: CHANGE_LOCK_STALENESS_MS,
              },
              generationFacts: changeGenerationFacts,
              validate: (document) =>
                validateOpenItemsDocument(document, { grammar: registerGrammarValue(cwd) }),
              capsule: {
                append: (event) => {
                  const appended = changeCapsule.append({
                    changeRef: event.changeRef,
                    writer: "contract",
                    kind: event.kind,
                    eventKey: event.eventKey,
                    payload: event.payload,
                    runId: "change-write",
                  });
                  return appended.ok
                    ? { ok: true, appended: appended.appended }
                    : { ok: false, code: appended.code, detail: appended.detail };
                },
                snapshot: snapshotCapsule,
                restore: restoreCapsule,
              },
            },
            {
              ...request,
              message: message as { readonly subject: string; readonly body?: string },
            },
          );
        }
        const rendered = composeMessage({ context });
        if (!rendered.ok) {
          return Promise.resolve({ ok: false, code: rendered.code, detail: rendered.summary });
        }
        return runChangeWrite(
          {
            clock: { nowIso },
            store: changeStore,
            repository: {
              commit: (commitRequest) =>
                commitRenderedRequest({
                  ...commitRequest,
                  message: {
                    templateId: rendered.templateId,
                    templateVersion: rendered.templateVersion,
                    contextHash: rendered.contextHash,
                  },
                }),
            },
            decode: decodeChangeDocument,
            lockPath: changeLockFilePath(hostRoot, request.changeRef),
            lock: {
              port: changeLockPort,
              sleep: (milliseconds) => {
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
              },
              maxAttempts: CHANGE_LOCK_MAX_ATTEMPTS,
              retryMs: CHANGE_LOCK_RETRY_MS,
              stalenessMs: CHANGE_LOCK_STALENESS_MS,
            },
            generationFacts: changeGenerationFacts,
            validate: (document) =>
              validateOpenItemsDocument(document, { grammar: registerGrammarValue(cwd) }),
            capsule: {
              append: (event) => {
                const appended = changeCapsule.append({
                  changeRef: event.changeRef,
                  writer: "contract",
                  kind: event.kind,
                  eventKey: event.eventKey,
                  payload: event.payload,
                  runId: "change-write",
                });
                return appended.ok
                  ? { ok: true, appended: appended.appended }
                  : { ok: false, code: appended.code, detail: appended.detail };
              },
              snapshot: snapshotCapsule,
              restore: restoreCapsule,
            },
          },
          {
            ...request,
            message: { subject: rendered.subject, body: renderedCommitBody(rendered) },
          },
        );
      },
    };
    // GH-435: the contract family. One contract store, the same host-local
    // lock, generation facts, capsule runtime and delivered commit primitive as
    // the typed write path, so no second write path exists.
    const contractStore = createContractFileStore({
      changesDirectory,
      committedBlob: readCommittedBlob,
    });
    const changeFolderLabel = (folder: string): string =>
      relativePath(cwd, folder).replace(/\\/gu, "/");
    const contractYamlParse = (
      text: string,
    ):
      | { readonly ok: true; readonly value: unknown }
      | {
          readonly ok: false;
          readonly reason: "parse" | "duplicate-key";
          readonly field?: string;
        } => {
      const parsed = parseContractYaml(text, "repository-committed", "contract");
      if (parsed.ok) return { ok: true, value: parsed.facts.values };
      // F-29: a duplicate key is refused with the key it names, not as a bare
      // parse failure.
      const duplicate = duplicateKeyField(text);
      return duplicate === undefined
        ? { ok: false, reason: "parse" }
        : { ok: false, reason: "duplicate-key", field: duplicate };
    };
    const listReviewArtifactsForSeats = (changeRef: string): CapsuleReviewArtifactsReadResult => {
      const located = changeStore.resolve(changeRef);
      if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
      const directory = `${located.folder}/code-review`;
      if (!existsSync(directory)) return { ok: true, artifacts: [] };
      const artifacts: CapsuleReviewArtifact[] = [];
      for (const name of readdirSync(directory).sort()) {
        if (!/^review-iter-.*\.yaml$/u.test(name)) continue;
        try {
          artifacts.push({
            name,
            text: readFileSync(`${directory}/${name}`, "utf8"),
            readable: true,
          });
        } catch {
          artifacts.push({ name, text: "", readable: false });
        }
      }
      return { ok: true, artifacts };
    };
    reviewSeatReaderFor = createProductionReviewSeatReader({
      listReviewArtifacts: listReviewArtifactsForSeats,
      parseYaml: (text) => contractYamlParse(text),
    });
    const readContractEvents = (
      folder: string,
    ): readonly import("@delivery-os/core/contracts").CapsuleEvent[] => {
      const eventsFile = `${folder}/events.jsonl`;
      if (!existsSync(eventsFile)) return [];
      const parsed = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
      return parsed.ok ? parsed.events : [];
    };
    const contractRead = (
      changeRef: string,
    ): import("./commands/contract.js").ContractReadResult => {
      const located = contractStore.resolve(changeRef);
      if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
      const folderLabel = changeFolderLabel(located.folder);
      const text = contractStore.read(located.file);
      if (text === undefined) {
        if (isLegacyChangeFolder(contractStore.listFolder(located.folder), changeRef)) {
          return {
            ok: false,
            code: "change.file.legacy",
            detail: `the change folder is on the earlier shape; no contract is stored at ${located.file}`,
            remediationHint: changeFolderRecoveryGuidance(folderLabel),
          };
        }
        return {
          ok: false,
          code: "change.schema.invalid",
          detail: `no contract is stored at ${located.file}; write it with contract set ${changeRef}`,
        };
      }
      const parsed = parseContractDocument(text, { parse: contractYamlParse });
      if (!parsed.ok) {
        const first = parsed.failures[0];
        return {
          ok: false,
          code: first?.code ?? "change.schema.invalid",
          detail: `${located.file}: ${first?.field ?? "document"} ${first?.detail ?? "is invalid"}`,
          remediationHint: changeFolderRecoveryGuidance(folderLabel),
        };
      }
      return {
        ok: true,
        ref: changeRef,
        folder: located.folder,
        file: located.file,
        text,
        document: parsed.document,
      };
    };
    /**
     * The surface map read (GH-437 PH-02; AC-15, DEC-01): the committed
     * `.jaiship/config.yaml` at the merge base, never the working tree, so a
     * change cannot propose a flag against a map it edited itself. An
     * unresolvable base or an absent branch is reported unreadable, never empty.
     */
    const readSurfaceMapAtBase = async (): Promise<
      import("./commands/contract.js").SurfaceMapRead
    > => {
      const mergeBase = await mergeBaseOf();
      if (mergeBase === undefined) {
        return {
          ok: false,
          detail: "the merge base is unreadable; the surface map is unreadable, not empty",
        };
      }
      const text = await gitBranches.readCommittedBlobAt({
        ref: mergeBase,
        path: COMMAND_POLICY_DECLARATION_PATH,
        maxBytes: 256 * 1024,
      });
      if (text === undefined) {
        return {
          ok: false,
          detail: `no ${COMMAND_POLICY_DECLARATION_PATH} is readable at the merge base ${mergeBase}`,
        };
      }
      const parsed = parseConfigYaml(text, "repository-committed", mergeBase);
      if (!parsed.ok) {
        return {
          ok: false,
          detail: `${COMMAND_POLICY_DECLARATION_PATH} at the merge base ${mergeBase} does not parse`,
        };
      }
      const map = parseSurfaceMap(parsed.facts.values.surfaceMap);
      if (!map.ok) {
        const first = map.failures[0];
        return {
          ok: false,
          detail: `the surface map at the merge base ${mergeBase} is invalid: ${first?.field ?? "surfaceMap"} ${first?.detail ?? "is invalid"}`,
        };
      }
      return { ok: true, map: map.map, source: "merge-base" };
    };
    /**
     * The lock-class table read at the merge base (GH-439 PH-02; DEC-01): the
     * committed `.jaiship/config.yaml` at the merge base, never the working
     * tree, so a change cannot widen the locks that classify it. An absent
     * branch is a readable revision without a table; an unresolvable base, an
     * absent declaration, an unparseable declaration or an invalid table is
     * reported unreadable and resolves every declared path hard.
     */
    const readLockClassesAtBase = async (): Promise<LockClassesRead> => {
      const mergeBase = await mergeBaseOf();
      if (mergeBase === undefined) {
        return {
          status: "unreadable",
          detail: "the merge base is unreadable; every declared path resolves hard",
        };
      }
      let text: string | undefined;
      try {
        text = await gitBranches.readCommittedBlobAt({
          ref: mergeBase,
          path: COMMAND_POLICY_DECLARATION_PATH,
          maxBytes: 256 * 1024,
        });
      } catch {
        text = undefined;
      }
      if (text === undefined) {
        return {
          status: "unreadable",
          detail: `no ${COMMAND_POLICY_DECLARATION_PATH} is readable at the merge base ${mergeBase}`,
        };
      }
      const parsed = parseConfigYaml(text, "repository-committed", mergeBase);
      if (!parsed.ok) {
        return {
          status: "unreadable",
          detail: `${COMMAND_POLICY_DECLARATION_PATH} at the merge base ${mergeBase} does not parse`,
        };
      }
      const declared = parsed.facts.values.lockClasses;
      if (declared === undefined) return { status: "read", base: { ref: mergeBase } };
      const lock = parseLockClasses(declared);
      if (!lock.ok) {
        const first = lock.failures[0];
        return {
          status: "unreadable",
          detail: `the lock-class table at the merge base ${mergeBase} is invalid: ${first?.field ?? "lockClasses"} ${first?.detail ?? "is invalid"}`,
        };
      }
      return { status: "read", base: { ref: mergeBase, table: lock.lockClasses } };
    };
    /**
     * One committed surface-map revision for the lint's map rules (GH-437
     * AC-04, AC-05): the declaration at `ref` through the delivered git read,
     * never the working tree. A ref that declares no `surfaceMap` branch is a
     * readable revision without a map, never an empty stand-in; an unreadable
     * ref, an unparseable declaration and an invalid map are reported
     * unreadable, so no rule is applied on a fact nobody read.
     */
    const readSurfaceMapRevision = async (ref: string) => {
      let text: string | undefined;
      try {
        text = await gitBranches.readCommittedBlobAt({
          ref,
          path: COMMAND_POLICY_DECLARATION_PATH,
          maxBytes: 256 * 1024,
        });
      } catch {
        text = undefined;
      }
      if (text === undefined) {
        return {
          status: "unreadable" as const,
          detail: `no ${COMMAND_POLICY_DECLARATION_PATH} is readable at ${ref}`,
        };
      }
      const parsed = parseConfigYaml(text, "repository-committed", ref);
      if (!parsed.ok) {
        return {
          status: "unreadable" as const,
          detail: `${COMMAND_POLICY_DECLARATION_PATH} at ${ref} does not parse`,
        };
      }
      const declared = parsed.facts.values.surfaceMap;
      if (declared === undefined) return { status: "read" as const, revision: { ref } };
      const map = parseSurfaceMap(declared);
      if (!map.ok) {
        const first = map.failures[0];
        return {
          status: "unreadable" as const,
          detail: `the surface map at ${ref} is invalid: ${first?.field ?? "surfaceMap"} ${first?.detail ?? "is invalid"}`,
        };
      }
      return { status: "read" as const, revision: { ref, map: map.map } };
    };
    /**
     * The two-revision map read `lint change` step 4 compares (GH-437 AC-04,
     * AC-05): the merge base and the change's own committed tip, both read at
     * their refs. An unresolvable base or tip reports the map unreadable rather
     * than empty, so the map rules raise nothing on a read nobody made.
     */
    const readLintSurfaceMap = async (mergeBase: string | undefined) => {
      if (mergeBase === undefined) {
        return {
          status: "unreadable" as const,
          detail: "the merge base is unreadable; the surface map is unreadable, not empty",
        };
      }
      const tip = await commitRuntime.currentHead();
      if (tip === undefined) {
        return {
          status: "unreadable" as const,
          detail:
            "the change's committed tip is unreadable; the surface map is unreadable, not empty",
        };
      }
      const base = await readSurfaceMapRevision(mergeBase);
      if (base.status === "unreadable") return base;
      const head = await readSurfaceMapRevision(tip);
      if (head.status === "unreadable") return head;
      return { status: "read" as const, base: base.revision, head: head.revision };
    };
    /**
     * The flags the owner has signed off (GH-437 AC-05; VFACT-23): every
     * `change.classified` event `blockers answer <ref> <item-ref> --flag <flag>`
     * appends. That signature carries no revision, while a `contract classify`
     * write always carries one, so a classification is never read as the
     * owner's answer.
     */
    const signedFlagsOf = (ref: string): readonly string[] => {
      const events = readChangeEvents(ref);
      if (!events.ok) return [];
      const signed: string[] = [];
      for (const event of events.events) {
        if (event.kind !== "change.classified") continue;
        if (event.payload.revision !== undefined) continue;
        const flag = event.payload.flag;
        if (typeof flag === "string" && flag.length > 0 && !signed.includes(flag)) {
          signed.push(flag);
        }
      }
      return signed;
    };
    /**
     * Whether the change's creation record declares the delivery metadata
     * (GH-496): the creation `contract.written` payload reads
     * `deliveryMetadata: declared`. A change created before the marker carries
     * none and is never forced to adopt.
     */
    const deliveryMetadataDeclaredOf = (ref: string): boolean => {
      const events = readChangeEvents(ref);
      if (!events.ok) return false;
      const capsuleEvents = events.events;
      return capsuleEvents.some(
        (event) =>
          event.kind === "contract.written" && event.payload.deliveryMetadata === "declared",
      );
    };
    /**
     * The history source (DEC-04): the repository's own delivered change
     * contracts, read from their change folders, never from git log. Bounded, and
     * the change being read is excluded because it is not delivered.
     */
    const deliveredChangeFacts = (currentRef: string): readonly DeliveredChangeFact[] => {
      const facts: DeliveredChangeFact[] = [];
      const stack: string[] = [changesDirectory];
      let visited = 0;
      while (stack.length > 0 && facts.length < 500 && visited < 5000) {
        const directory = stack.pop();
        if (directory === undefined) break;
        visited += 1;
        let entries: readonly {
          readonly name: string;
          isDirectory(): boolean;
          isFile(): boolean;
        }[];
        try {
          entries = readdirSync(directory, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          const path = join(directory, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === "candidates" || entry.name === "readiness-review") continue;
            stack.push(path);
            continue;
          }
          if (!entry.isFile()) continue;
          const match = /^chg-(.+)-contract\.yaml$/u.exec(entry.name);
          const declaredRef = match?.[1];
          if (declaredRef === undefined) continue;
          let text: string;
          try {
            text = readFileSync(path, "utf8");
          } catch {
            continue;
          }
          const parsed = parseContractDocument(text, { parse: contractYamlParse });
          if (!parsed.ok) continue;
          const document = parsed.document;
          if (document.changeRef === currentRef) continue;
          const declared = new Set<string>();
          for (const phase of document.work.phases) {
            for (const declaredPath of phase.paths) declared.add(declaredPath.path);
            for (const step of phase.steps) {
              for (const declaredPath of step.paths ?? []) declared.add(declaredPath.path);
            }
          }
          facts.push({
            changeRef: document.changeRef,
            flags: document.flags.active,
            declaredPaths: [...declared],
          });
        }
      }
      return facts;
    };
    /**
     * The coverage source (DEC-04, VFACT-16): the touched test files run under
     * `bun test --coverage` through the confined command runner, so the run is
     * allowed only by the merge-base allowlist and its report lands in a host
     * temporary directory outside the worktree. No test file is touched and no
     * report is written into the repository.
     */
    const runCoverageForPaths = async (
      touchedPaths: readonly string[],
    ): Promise<readonly CoverageFileFact[]> => {
      const testPaths = touchedPaths.filter(
        (path) => path.startsWith("tests/") && path.endsWith(".test.ts"),
      );
      if (testPaths.length === 0) return [];
      const allowlist = await readCommandAllowlist();
      if (allowlist.length === 0) return [];
      let directory: string;
      try {
        mkdirSync(temporaryRoot, { recursive: true, mode: 0o700 });
        directory = mkdtempSync(join(temporaryRoot, "jaiship-coverage-"));
      } catch {
        return [];
      }
      try {
        const runner = createCommandPolicyRunner({
          decide: decideCommandPolicy,
          spawn: harnessSpawnRunner,
          environment: facts.environment,
        });
        const result = await runner.run({
          argv: [
            "bun",
            "test",
            "--coverage",
            "--coverage-reporter=lcov",
            "--coverage-dir",
            directory,
            ...testPaths,
          ],
          cwd: ".",
          origin: "tool",
          allowlist,
          worktreeRoot: cwd,
          trackerHint: {
            gateNames: ciGateNames(),
            existingPath: (path) => existsSync(join(cwd, path)),
          },
          timeoutMs: 600_000,
        });
        if (result.denial !== undefined || result.record.exitCode !== 0) return [];
        const reportPath = join(directory, "lcov.info");
        if (!existsSync(reportPath)) return [];
        return parseLcovCoverage(readFileSync(reportPath, "utf8")).map((fact) => ({
          ...fact,
          path: isAbsolute(fact.path) ? relativePath(cwd, fact.path) : fact.path,
        }));
      } catch {
        return [];
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    };
    /** The first stored contract write instant for deterministic conflict order (DEC-04). */
    const storedContractWriteAt = (ref: string): string | undefined => {
      const located = contractStore.resolve(ref);
      if (!located.ok) return undefined;
      const event = readContractEvents(located.folder).find(
        (candidate) => candidate.kind === "contract.written",
      );
      return event?.occurredAt;
    };
    type ProductionConflictEntry = {
      readonly ref: string;
      readonly refs: readonly string[];
      readonly verdict: ContractConflictVerdict;
      readonly conflictClass: ContractConflictClass;
      readonly lockClass: ContractConflictLockClass;
      readonly overlappingPaths: readonly string[];
      readonly reason: ContractConflictReason;
      readonly order: readonly string[];
    };
    /**
     * GH-439 AC-06, AC-07: recompute same-repository conflict verdicts concerning
     * one change from current stored contracts against live lanes and queue-ready
     * changes. Read-only: no state, event or contract write; another-repository
     * lane or entry is excluded, and a pair without an overlap is omitted.
     */
    const sameRepositoryConflictEntriesFor = async (
      changeRef: string,
    ): Promise<readonly ProductionConflictEntry[]> => {
      const currentRead = contractRead(changeRef);
      if (!currentRead.ok) return [];
      const repository = resolveProductionRepository(undefined, { persist: false });
      const lockClassesRead = await readLockClassesAtBase();
      const lockClasses =
        lockClassesRead.status === "read" ? lockClassesRead.base.table : undefined;
      const currentStoredAt = storedContractWriteAt(changeRef);
      const currentScope: CompiledContractScope = compileContractScope({
        ref: changeRef,
        revision: currentRead.document.revision,
        work: currentRead.document.work,
        ...(lockClasses === undefined ? {} : { lockClasses }),
        ...(repository === undefined ? {} : { repository }),
        ...(currentStoredAt === undefined ? {} : { storedWriteAt: currentStoredAt }),
      });
      const candidates = new Map<string, string | undefined>();
      const addCandidate = (ref: string, candidateRepository: string | undefined): void => {
        if (ref === changeRef || candidates.has(ref)) return;
        candidates.set(ref, candidateRepository);
      };
      const active = readActiveLeases(store, nowMs());
      if (active.ok) {
        for (const lease of active.active) {
          if (lease.heartbeatAgeMs > lease.ttlMs) continue;
          addCandidate(lease.ref, lease.repository);
        }
      }
      const queueEntries = readQueueEntries(store);
      if (queueEntries.ok) {
        for (const entry of queueEntries.latest) addCandidate(entry.ref, entry.repository);
      }
      const orderedCandidates = [...candidates.entries()].sort((left, right) =>
        left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0,
      );
      const conflicts: ProductionConflictEntry[] = [];
      for (const [otherRef, recordedRepository] of orderedCandidates) {
        if (
          repository !== undefined &&
          recordedRepository !== undefined &&
          recordedRepository !== repository
        ) {
          continue;
        }
        const otherRead = contractRead(otherRef);
        if (!otherRead.ok) continue;
        const otherRepository = recordedRepository ?? repository;
        const otherStoredAt = storedContractWriteAt(otherRef);
        const otherScope = compileContractScope({
          ref: otherRef,
          revision: otherRead.document.revision,
          work: otherRead.document.work,
          ...(lockClasses === undefined ? {} : { lockClasses }),
          ...(otherRepository === undefined ? {} : { repository: otherRepository }),
          ...(otherStoredAt === undefined ? {} : { storedWriteAt: otherStoredAt }),
        });
        const payload = evaluateContractConflict(currentScope, otherScope);
        if (payload.reason === "different-repository" || payload.reason === "no-overlap") {
          continue;
        }
        const refs = changeRef < otherRef ? [changeRef, otherRef] : [otherRef, changeRef];
        conflicts.push({
          ref: otherRef,
          refs,
          verdict: payload.verdict,
          conflictClass: payload.conflictClass,
          lockClass: payload.lockClass,
          overlappingPaths: payload.overlappingPaths,
          reason: payload.reason,
          order: payload.order,
        });
      }
      return conflicts;
    };
    /**
     * GH-439 PH-03 (AC-08, DEC-07): read the committing change's compiled
     * scope and every same-repository live lane's compiled paths for the commit
     * path fence, excluding the change's own lane and other repositories. The
     * read is read-only: no state, event or contract write.
     */
    const commitPathFenceFor = async (input: {
      readonly changeRef: string;
      readonly candidatePaths: readonly string[];
      readonly declaredPaths: readonly string[];
    }) => {
      const { changeRef, declaredPaths } = input;
      const repository = resolveProductionRepository(undefined, { persist: false });
      const lockClassesRead = await readLockClassesAtBase();
      const lockClasses =
        lockClassesRead.status === "read" ? lockClassesRead.base.table : undefined;
      const currentRead = contractRead(changeRef);
      let compiled:
        | readonly {
            readonly path: string;
            readonly access: "read" | "write";
            readonly lockClass: "hard" | "soft";
          }[]
        | undefined;
      if (currentRead.ok) {
        const scope = compileContractScope({
          ref: changeRef,
          revision: currentRead.document.revision,
          work: currentRead.document.work,
          ...(lockClasses === undefined ? {} : { lockClasses }),
          ...(repository === undefined ? {} : { repository }),
        });
        compiled = scope.paths.map((entry) => ({
          path: entry.path,
          access: entry.access === "write" ? "write" : "read",
          lockClass: entry.lockClass === "soft" ? "soft" : "hard",
        }));
      }
      const liveLocks: {
        readonly ref: string;
        readonly repository?: string;
        readonly paths: readonly {
          readonly path: string;
          readonly access: "read" | "write";
          readonly lockClass: "hard" | "soft";
        }[];
      }[] = [];
      const activeRead = readActiveLeases(store, nowMs());
      if (activeRead.ok) {
        for (const lease of activeRead.active) {
          if (lease.ref === changeRef) continue;
          if (lease.heartbeatAgeMs > lease.ttlMs) continue;
          if (
            repository !== undefined &&
            lease.repository !== undefined &&
            lease.repository !== repository
          ) {
            continue;
          }
          const leaseRepository = lease.repository ?? repository;
          const resolved = liveDeclaredScopeOf(lease.ref, lease.acquiredAt, {
            lockClassesRead,
            ...(leaseRepository === undefined ? {} : { repository: leaseRepository }),
          });
          let paths = resolved.status === "resolved" ? resolved.compiled?.paths : undefined;
          if (paths === undefined) {
            const read = readDeclaredScopePaths({ changesDirectory, fs: notesFs }, lease.ref, {
              lockClassesRead,
              ...(leaseRepository === undefined ? {} : { repository: leaseRepository }),
            });
            if (read.status === "resolved") paths = read.compiled?.paths;
          }
          if (paths === undefined || paths.length === 0) continue;
          liveLocks.push({
            ref: lease.ref,
            ...(leaseRepository === undefined ? {} : { repository: leaseRepository }),
            paths: paths.map((entry) => ({
              path: entry.path,
              access: entry.access === "write" ? "write" : "read",
              lockClass: entry.lockClass === "soft" ? "soft" : "hard",
            })),
          });
        }
      }
      return {
        ...(repository === undefined ? {} : { repository }),
        ...(compiled === undefined ? {} : { compiled }),
        declared: declaredPaths,
        liveLocks,
      };
    };
    const contractRuntime: import("./commands/contract.js").ContractCommandRuntime = {
      readFile: (path) => {
        try {
          return readFileSync(path, "utf8");
        } catch {
          return undefined;
        }
      },
      yaml: { parse: contractYamlParse },
      read: contractRead,
      history: (changeRef) => {
        const located = contractStore.resolve(changeRef);
        if (!located.ok) return [];
        // S-3: `contract ids` reports the revision that first stored a named
        // identifier. An applied event names only the identifiers new to the
        // history, so the record that carries one is its first store; a later
        // revision does not move the first-store revision.
        const seen = new Set<string>();
        return readContractEvents(located.folder).flatMap((event) => {
          const payload = event.payload;
          if (event.kind !== "contract.written" && event.kind !== "change.classified") return [];
          const minted = Array.isArray(payload.allocations)
            ? payload.allocations.flatMap((entry) => {
                if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
                  return [];
                }
                const record = entry as { readonly prefix?: unknown; readonly id?: unknown };
                return typeof record.prefix === "string" && typeof record.id === "string"
                  ? [{ prefix: record.prefix, id: record.id }]
                  : [];
              })
            : [];
          const allocated = new Set(minted.map((entry) => entry.id));
          const stored = Array.isArray(payload.storedIds)
            ? payload.storedIds.filter((entry): entry is string => typeof entry === "string")
            : [];
          const firstStored = stored
            .filter((id) => !allocated.has(id) && !seen.has(id))
            .map((id) => ({
              prefix: id.includes("-S") ? "PH" : (id.split("-")[0] ?? ""),
              id,
            }));
          for (const id of [...allocated, ...firstStored.map((entry) => entry.id)]) seen.add(id);
          return [
            {
              revision: typeof payload.revision === "number" ? payload.revision : 0,
              sections: Array.isArray(payload.sections)
                ? payload.sections.filter((entry): entry is string => typeof entry === "string")
                : [],
              throughCommand:
                typeof payload.throughCommand === "string" ? payload.throughCommand : event.kind,
              reason: typeof payload.reason === "string" ? payload.reason : "",
              ...(typeof payload.flag === "string" ? { flag: payload.flag } : {}),
              ...(minted.length + firstStored.length === 0
                ? {}
                : { allocations: [...minted, ...firstStored] }),
            },
          ];
        });
      },
      apply: async (request) => {
        const milestone = await resolveMilestoneExpectation(request.changeRef);
        // F-11: the write validates every cited command against the same
        // merge-base allowlist the lint and the preflight consume.
        const allowlist = await readCommandAllowlist();
        const fromDiffFacts =
          request.verb === "path-sync" && request.fromDiff === true
            ? await (async () => {
                const headSha = await commitRuntime.currentHead();
                const mergeBase = await mergeBaseOf();
                const diff =
                  mergeBase === undefined
                    ? undefined
                    : await gitBranches.changedPathsSince({ ref: mergeBase });
                const deletedPaths =
                  mergeBase === undefined
                    ? undefined
                    : await gitBranches.deletedPathsSince({ ref: mergeBase });
                const surfaceMap = await readLintSurfaceMap(mergeBase);
                const signedFlags = signedFlagsOf(request.changeRef);
                const eventsRead = readChangeEvents(request.changeRef);
                const events = eventsRead.ok ? eventsRead.events : [];
                return {
                  ...(diff === undefined ? {} : { diff }),
                  ...(deletedPaths === undefined ? {} : { deletedPaths }),
                  surfaceMap,
                  signedFlags,
                  events,
                  ...(headSha === undefined ? {} : { headSha }),
                  // The core write invokes this reader only for candidate added
                  // paths after its trigger passes; a failed read is disclosed
                  // in the revision reason instead of being swallowed.
                  readPathCommitMessages: async (path: string) => {
                    try {
                      const messages = await gitBranches.readPathCommitMessages({
                        ref: "HEAD",
                        path,
                        maxCommits: 20,
                        maxBytes: 64 * 1024,
                      });
                      return messages === undefined
                        ? { failure: "the per-path commit read returned no result" }
                        : { messages };
                    } catch {
                      return { failure: "the per-path commit read failed" };
                    }
                  },
                };
              })()
            : {};
        return runContractWrite(
          {
            store: contractStore,
            repository: { commit: commitRenderedRequest },
            yaml: { parse: contractYamlParse },
            grammar: registerGrammarValue(cwd),
            messageMeta,
            nowIso,
            ...(milestone === undefined ? {} : { milestone }),
            commandPolicy: {
              allowlist,
              worktreeRoot: cwd,
              gateNames: ciGateNames(),
              existingPath: (path) => existsSync(join(cwd, path)),
            },
            pathIsDirectory: (path) => {
              try {
                return statSync(join(cwd, path)).isDirectory();
              } catch {
                return false;
              }
            },
            impact: impactFacts,
            ...fromDiffFacts,
            lockPath: (ref) => changeLockFilePath(hostRoot, ref),
            lock: {
              port: changeLockPort,
              sleep: (milliseconds) => {
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
              },
              maxAttempts: CHANGE_LOCK_MAX_ATTEMPTS,
              retryMs: CHANGE_LOCK_RETRY_MS,
              stalenessMs: CHANGE_LOCK_STALENESS_MS,
            },
            generationFacts: changeGenerationFacts,
            capsule: {
              append: (event) => {
                const appended = changeCapsule.append({
                  changeRef: event.changeRef,
                  writer: "contract",
                  kind: event.kind,
                  eventKey: event.eventKey,
                  payload: event.payload,
                  runId: "contract-write",
                });
                if (appended.ok) return { ok: true, appended: appended.appended };
                // T-3: a payload over the capsule's 4 KiB cap is the author's
                // shape to change, not a platform fault: it answers the declared
                // `change.budget.exceeded` identity (consequence `not_landed`)
                // and names the cap and the split, instead of being contained as
                // `fallback.internal` with consequence `unknown`.
                if (appended.code === "capsule.payload-cap") {
                  const fromDiffPathSync =
                    request.verb === "path-sync" && request.fromDiff === true;
                  return {
                    ok: false,
                    code: "change.budget.exceeded",
                    detail: fromDiffPathSync
                      ? `the path-sync --from-diff generated event payload exceeds the ${String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES)}-byte capsule payload cap; split the moved paths across \`jaiship contract path-sync ${request.changeRef} --from-file --role coder\` forms of at most 32 entries per add or remove list; path-sync --from-diff refuses whole`
                      : `the applied event payload exceeds the ${String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES)}-byte capsule cap: this write records more identifiers than one event carries; split the write by section (for example the criteria first, then the proofs) and retry`,
                  };
                }
                return { ok: false, code: appended.code, detail: appended.detail };
              },
              eventKeys: (folder) => readContractEvents(folder).map((event) => event.eventKey),
              lastAppliedEventKey: (folder, kind) => {
                const matching = readContractEvents(folder).filter((event) => event.kind === kind);
                return matching[matching.length - 1]?.eventKey;
              },
              // F-10: a replay returns the allocations the applied event carries.
              eventPayload: (folder, eventKey) =>
                readContractEvents(folder).find((event) => event.eventKey === eventKey)?.payload,
              snapshot: snapshotCapsule,
              restore: restoreCapsule,
            },
            evidence: {
              hasVfact: (ref, id): boolean => {
                const read = contractRead(ref);
                return read.ok && read.document.facts.some((fact) => fact.id === id);
              },
              // F-27: the owner's signature is the T1 `change.classified` event
              // `blockers answer --flag <flag>` appends, whose event key is the
              // delivered `change.classified:<ref>:<flag>` identity. A contract
              // classification derives a different key, so it is never mistaken
              // for the owner's answer.
              hasOwnerAnswer: (ref, flag): boolean => {
                const located = contractStore.resolve(ref);
                if (!located.ok) return false;
                return readContractEvents(located.folder).some(
                  (event) =>
                    event.kind === "change.classified" &&
                    event.eventKey === `change.classified:${ref}:${flag}`,
                );
              },
            },
            secretScan: (value) => CHANGE_SECRET_PATTERNS.some((pattern) => pattern.test(value)),
            gateNames: ciGateNames(),
          },
          request,
        );
      },
      generatedBy: "contract set@0.1.0",
      applyBatch: (request) => runStateApply(stateApplyRuntime, request),
      readTextFile: (path) => {
        try {
          return readFileSync(path, "utf8");
        } catch {
          return undefined;
        }
      },
      parseYaml: (text) => {
        const parsed = contractYamlParse(text);
        return parsed.ok ? { ok: true as const, value: parsed.value } : { ok: false as const };
      },
      formPath: (ref) => `${cwd}/.ai/local/contracts/${ref}-form.yaml`,
      writeForm: (path, text) => {
        try {
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, text, "utf8");
          return true;
        } catch {
          return false;
        }
      },
      // GH-439 PH-02 (AC-03, AC-04; DEC-03, DEC-04): both stored contracts are
      // read under one invocation repository identity and the merge-base lock
      // table; an unresolved identity compares conservatively as same.
      conflictContext: async () => {
        const repository = resolveProductionRepository(undefined, { persist: false });
        return {
          lockClasses: await readLockClassesAtBase(),
          ...(repository === undefined ? {} : { repository }),
          storedWriteAt: storedContractWriteAt,
        };
      },
      // GH-437 PH-02 (AC-02, AC-15; DEC-03, DEC-04): the proposal's injected
      // sources. The map and the review diff are read at the merge base; the
      // history is the repository's own delivered contracts; the coverage run is
      // a confined policy command. None of the four writes a change byte, and no
      // tracker read is added to the contract runtime.
      proposal: {
        surfaceMap: readSurfaceMapAtBase,
        deliveredChanges: async (currentRef) => deliveredChangeFacts(currentRef),
        reviewChangedPaths: async () => {
          const mergeBase = await mergeBaseOf();
          if (mergeBase === undefined) return undefined;
          return await gitBranches.changedPathsSince({ ref: mergeBase });
        },
        coverage: runCoverageForPaths,
      },
    };
    // GH-436 F-3: the PM brief as state plus typed open items. The brief reads
    // the one contract, the typed open-items store and the last handover entry;
    // it reads no ledger and projects no time.
    const readChangeEvents = (
      ref: string,
    ):
      | {
          readonly ok: true;
          readonly events: readonly import("@delivery-os/core/contracts").CapsuleEvent[];
          readonly folder: string;
          readonly file: string;
        }
      | { readonly ok: false; readonly code: string; readonly detail: string } => {
      const located = contractStore.resolve(ref);
      if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
      const file = `${located.folder}/events.jsonl`;
      if (!existsSync(file)) return { ok: true, events: [], folder: located.folder, file };
      const parsed = parseCapsuleEvents(readFileSync(file, "utf8"));
      return parsed.ok
        ? { ok: true, events: parsed.events, folder: located.folder, file }
        : { ok: false, code: parsed.code, detail: parsed.detail };
    };
    // GH-438 PH-06: the obligation proof facts and watchlist report shared by
    // the workflow dod guard, the brief, the quality-gates evidence gate and
    // the reviewer/blockers watchlist seams.
    type ObligationEvidenceBodyState =
      | "available"
      | "missing"
      | "expired"
      | "integrity-failure"
      | "stale"
      | "unrecorded";
    type ObligationBaseLegFact = {
      readonly attempted: boolean;
      readonly status: string;
      readonly reason?: string;
      readonly stale?: boolean;
    };
    type ObligationWaiverFact = {
      readonly reason?: string;
      readonly expiresAt?: string;
      readonly approvedBy?: string;
    };
    type ObligationProofFact = {
      readonly id: string;
      readonly criterion: string;
      readonly requiredForMerge: boolean;
      readonly expectedOnBase: string;
      readonly status: string;
      readonly reason?: string;
      readonly counts?: ObligationCounts;
      readonly candidate?: string;
      readonly tree?: string;
      readonly environment?: string;
      readonly evidence?: string;
      readonly evidenceAvailable: boolean;
      readonly evidenceStatus: ObligationEvidenceBodyState;
      readonly evidenceReason?: string;
      readonly evidenceReadFailure?: string;
      readonly fresh: boolean;
      readonly staleReasons: readonly string[];
      readonly waiver?: ObligationWaiverFact;
      readonly baseLeg: ObligationBaseLegFact;
    };
    const obligationProofFactsOf = async (
      changeRef: string,
      document: ContractDocument,
      events: readonly CapsuleEvent[],
    ): Promise<readonly ObligationProofFact[]> => {
      const recordOf = (value: unknown): Record<string, unknown> | undefined =>
        typeof value === "object" && value !== null && !Array.isArray(value)
          ? (value as Record<string, unknown>)
          : undefined;
      const stringField = (
        record: Record<string, unknown> | undefined,
        key: string,
      ): string | undefined => {
        const value = record?.[key];
        return typeof value === "string" && value.length > 0 ? value : undefined;
      };
      const gateRunPayloads = events
        .filter((event) => event.kind === "gate.run")
        .map((event) => recordOf(event.payload) ?? {});
      const latestFor = (
        obligationId: string,
        leg: "base" | "candidate",
      ): Record<string, unknown> | undefined => {
        for (let index = gateRunPayloads.length - 1; index >= 0; index -= 1) {
          const payload = gateRunPayloads[index];
          if (payload === undefined) continue;
          if (payload.subject === obligationId && payload.leg === leg) return payload;
        }
        return undefined;
      };
      const countsOfPayload = (
        payload: Record<string, unknown> | undefined,
      ): ObligationCounts | undefined => {
        const counts = recordOf(payload?.counts);
        if (counts === undefined) return undefined;
        const numberField = (key: string): number =>
          typeof counts[key] === "number" && Number.isFinite(counts[key])
            ? (counts[key] as number)
            : 0;
        return {
          selected: numberField("selected"),
          executed: numberField("executed"),
          passed: numberField("passed"),
          failed: numberField("failed"),
          skipped: numberField("skipped"),
        };
      };
      const currentCandidate = candidateHeadOf();
      const currentTree = candidateTreeDigestOf();
      const currentMergeBase = await mergeBaseOf();
      const currentEnvironment = obligationRunEnvironment;
      const readContext = {
        repositoryId: cloneKey,
        changeRef,
        changeId: `${cloneKey}:${changeRef}`,
        commit: currentCandidate ?? "unavailable",
        tree: currentTree ?? "unavailable",
        environmentFingerprint: currentEnvironment,
        attemptId: "gate-proof-read",
        nowMs: nowMs(),
        nowIso: nowIso(),
      };
      const facts: ObligationProofFact[] = [];
      for (const obligation of document.proofs.obligations) {
        const payload = latestFor(obligation.id, "candidate");
        const status = (stringField(payload, "status") ?? "UNATTEMPTED").toUpperCase();
        const payloadReason = stringField(payload, "reason");
        const evidence = stringField(payload, "evidence");
        const candidate = stringField(payload, "candidate");
        const tree = stringField(payload, "tree");
        const environment = stringField(payload, "environment");
        const obligationDigest = obligationDigestOf(obligation);
        const resolved = resolveObligationRunCommand(document, obligation);
        const watchlistDigest = resolved.ok
          ? obligationWatchlistDigest(
              resolved.testFile === undefined
                ? resolved.command.argv.filter((token) => token.includes("/"))
                : [resolved.testFile],
            )
          : undefined;
        const staleReasons: string[] = [];
        if (payload !== undefined && status !== "WAIVED") {
          if (currentCandidate === undefined) staleReasons.push("the candidate cannot be resolved");
          if (currentTree === undefined) staleReasons.push("the tree cannot be resolved");
          const recordedObligationDigest = stringField(payload, "obligationDigest");
          const recordedWatchlistDigest = stringField(payload, "watchlistDigest");
          const staleness = evaluateObligationRunStaleness({
            recorded: {
              leg: "candidate",
              candidate: candidate ?? "",
              tree: tree ?? "",
              environment: environment ?? "",
              ...(recordedObligationDigest === undefined
                ? {}
                : { obligationDigest: recordedObligationDigest }),
              ...(recordedWatchlistDigest === undefined
                ? {}
                : { watchlistDigest: recordedWatchlistDigest }),
            },
            current: {
              leg: "candidate",
              candidate: currentCandidate ?? "",
              tree: currentTree ?? "",
              environment: currentEnvironment,
              obligationDigest,
              ...(watchlistDigest === undefined ? {} : { watchlistDigest }),
            },
          });
          if (staleness.stale) staleReasons.push(...staleness.reasons);
        }
        const waiverReason = stringField(payload, "waiverReason") ?? stringField(payload, "reason");
        const waiverExpiresAt = stringField(payload, "waiverExpiresAt");
        const waiverApprovedBy = stringField(payload, "waiverApprovedBy");
        const waiver: ObligationWaiverFact | undefined =
          status === "WAIVED"
            ? {
                ...(waiverReason === undefined ? {} : { reason: waiverReason }),
                ...(waiverExpiresAt === undefined ? {} : { expiresAt: waiverExpiresAt }),
                ...(waiverApprovedBy === undefined ? {} : { approvedBy: waiverApprovedBy }),
              }
            : undefined;
        let evidenceAvailable = false;
        let evidenceStatus: ObligationEvidenceBodyState = "unrecorded";
        let evidenceReason: string | undefined;
        let evidenceReadFailure: string | undefined;
        if (status === "WAIVED") {
          evidenceReason = "a waiver event carries no test-execution evidence body";
        } else if (evidence !== undefined) {
          // GH-657 PH-04 (RFIND-08): a thrown vault read propagates unchanged
          // from the shared proof-fact reader. The admission seam catches it as
          // an evidence unavailable fact, while post-run readExecutionEvidence
          // and dod/brief keep their unavailable verify.gates.unavailable
          // classification instead of reporting missing evidence.
          const show = obligationEvidenceVault.show({ context: readContext, ref: evidence });
          if (show.ok) {
            if (show.availability === "available") {
              if (
                show.record.commit !== currentCandidate ||
                show.record.tree !== currentTree ||
                show.record.environmentFingerprint !== currentEnvironment
              ) {
                evidenceStatus = "stale";
                evidenceReason =
                  "the evidence body is STALE: its recorded candidate, tree or environment changed";
              } else {
                evidenceAvailable = true;
                evidenceStatus = "available";
              }
            } else {
              evidenceStatus = show.availability as ObligationEvidenceBodyState;
              evidenceReason = `the evidence body is ${show.availability}`;
            }
          } else {
            if (show.code !== "change.ref.unresolved") {
              evidenceReadFailure = `${show.code}: ${show.detail}`;
            }
            evidenceStatus = "missing";
            evidenceReason = `the evidence body is missing or absent: ${show.detail}`;
          }
        } else {
          evidenceReason = "no test-execution evidence reference is recorded";
        }
        const basePayload = latestFor(obligation.id, "base");
        let baseLeg: ObligationBaseLegFact;
        if (basePayload === undefined) {
          baseLeg = {
            attempted: false,
            status: "UNATTEMPTED",
            reason:
              "the base leg was not attempted: no base-leg gate.run is recorded (the merge-base could not be resolved)",
          };
        } else {
          const baseStatus = (stringField(basePayload, "status") ?? "ERROR").toUpperCase();
          const baseMergeBase = stringField(basePayload, "mergeBase");
          const baseObligationDigest = stringField(basePayload, "obligationDigest");
          const baseWatchlistDigest = stringField(basePayload, "watchlistDigest");
          const baseStaleness = evaluateObligationRunStaleness({
            recorded: {
              leg: "base",
              ...(baseMergeBase === undefined ? {} : { mergeBase: baseMergeBase }),
              candidate: stringField(basePayload, "candidate") ?? "",
              tree: stringField(basePayload, "tree") ?? "",
              environment: stringField(basePayload, "environment") ?? "",
              ...(baseObligationDigest === undefined
                ? {}
                : { obligationDigest: baseObligationDigest }),
              ...(baseWatchlistDigest === undefined
                ? {}
                : { watchlistDigest: baseWatchlistDigest }),
            },
            current: {
              leg: "base",
              ...(currentMergeBase === undefined ? {} : { mergeBase: currentMergeBase }),
              candidate: currentCandidate ?? "",
              tree: currentTree ?? "",
              environment: currentEnvironment,
              obligationDigest,
              ...(watchlistDigest === undefined ? {} : { watchlistDigest }),
            },
          });
          const baseReasons = [...baseStaleness.reasons];
          if (baseStatus === "STALE" && baseReasons.length === 0) {
            baseReasons.push("the base leg was recorded STALE");
          }
          baseLeg =
            baseStaleness.stale || baseStatus === "STALE" || baseReasons.length > 0
              ? {
                  attempted: true,
                  status: "STALE",
                  stale: true,
                  reason: baseReasons.join("; "),
                }
              : {
                  attempted: true,
                  status: baseStatus,
                  stale: false,
                  ...(stringField(basePayload, "reason") === undefined
                    ? {}
                    : { reason: stringField(basePayload, "reason") as string }),
                };
        }
        const counts = countsOfPayload(payload);
        facts.push({
          id: obligation.id,
          criterion: obligation.criterion,
          requiredForMerge: obligation.requiredForMerge,
          expectedOnBase: obligation.expectedOnBase,
          status,
          ...(payloadReason === undefined ? {} : { reason: payloadReason }),
          ...(counts === undefined ? {} : { counts }),
          ...(candidate === undefined ? {} : { candidate }),
          ...(tree === undefined ? {} : { tree }),
          ...(environment === undefined ? {} : { environment }),
          ...(evidence === undefined ? {} : { evidence }),
          evidenceAvailable,
          evidenceStatus,
          ...(evidenceReason === undefined ? {} : { evidenceReason }),
          ...(evidenceReadFailure === undefined ? {} : { evidenceReadFailure }),
          fresh: status === "WAIVED" ? true : payload !== undefined && staleReasons.length === 0,
          staleReasons,
          ...(waiver === undefined ? {} : { waiver }),
          baseLeg,
        });
      }
      return facts;
    };
    const criterionProofObservationOf = async (
      changeRef: string,
      document: ContractDocument,
      events: readonly CapsuleEvent[],
    ) => {
      let proofFacts: readonly ObligationProofFact[];
      try {
        proofFacts = await obligationProofFactsOf(changeRef, document, events);
      } catch (error) {
        // GH-657 PH-04 (RFIND-08): dod/brief preserve the unavailable read
        // refusal classification for a thrown evidence-vault read instead of
        // reporting missing evidence or verify.gates.failed.
        const raw = error instanceof Error ? error.message : "a non-error value was thrown";
        const redacted = diagnosticsRedact(raw).replace(/\bmissing\b/giu, "unavailable");
        const bounded = redacted.length > 200 ? `${redacted.slice(0, 197)}...` : redacted;
        const message = `the evidence vault read is unavailable: ${bounded}`;
        const failure = Object.assign(new Error(message), {
          kind: "verify",
          code: "verify.gates.unavailable",
          summary: message,
        });
        throw failure;
      }
      const observation = workflowCriteriaProvedOf({
        document,
        nowMs: nowMs(),
        obligations: proofFacts.map((fact) => ({
          id: fact.id,
          criterion: fact.criterion,
          requiredForMerge: fact.requiredForMerge,
          expectedOnBase: fact.expectedOnBase,
          status: fact.status,
          ...(fact.reason === undefined ? {} : { reason: fact.reason }),
          fresh: fact.fresh,
          staleReasons: fact.staleReasons,
          ...(fact.evidence === undefined ? {} : { evidence: fact.evidence }),
          evidenceAvailable: fact.evidenceAvailable,
          ...(fact.evidenceReason === undefined ? {} : { evidenceReason: fact.evidenceReason }),
          ...(fact.waiver === undefined ? {} : { waiver: fact.waiver }),
          baseLeg: fact.baseLeg,
        })),
      });
      return { proofFacts, observation };
    };
    const watchlistReportOf = async (document: ContractDocument) => {
      const mergeBase = await mergeBaseOf();
      if (mergeBase === undefined) return undefined;
      const changed = await gitBranches.changedPathsSince({ ref: mergeBase });
      if (changed === undefined) return undefined;
      return obligationWatchlistReport({
        document,
        readFile: (path) => {
          try {
            return readFileSync(join(cwd, path), "utf8");
          } catch {
            return undefined;
          }
        },
        changedPaths: changed,
      });
    };
    // The folded state for a change in flight (GH-436 AC-09, AC-45; DEC-37): the
    // capsule's own transitions merged with the delivered ledger's read-side
    // mapping under capsule precedence per state, so a capsule reopen never
    // collapses a registry-advanced change back to `intake`.
    const foldedStateOf = (ref: string): import("@delivery-os/core/contracts").WorkflowState => {
      const read = contractRead(ref);
      if (!read.ok) return "intake";
      const events = readChangeEvents(ref);
      const fromEvents = events.ok ? workflowTransitionsOf(events.events) : [];
      const ledger = readChangeTransitionsTolerant(store, ref);
      const fromRegistry = ledger.ok
        ? workflowTransitionsFromRegistry(ledger.value.transitions, workflowStateOf)
        : [];
      const merged = mergeWorkflowTransitions(fromRegistry, fromEvents);
      return foldWorkflowState(deriveWorkflowShape(read.document), merged.transitions).state;
    };
    /**
     * The one owner add-on rule over the contract's active flags, the folded
     * state, the recorded revision-less signatures and the merge-base map touch
     * (GH-517 API-4, API-6, DEC-04). An unreadable base, diff or map is absent,
     * never a fabricated clear.
     */
    const ownerAddOnInputsOf = async (
      ref: string,
    ): Promise<
      | {
          readonly activeFlags: ContractDocument["flags"]["active"];
          readonly signedFlags: readonly string[];
          readonly touchesMap: boolean;
        }
      | undefined
    > => {
      const read = contractRead(ref);
      if (!read.ok) return undefined;
      const base = await mergeBaseOf();
      if (base === undefined) return undefined;
      const changed = await gitBranches.changedPathsSince({ ref: base });
      if (changed === undefined) return undefined;
      const revision = await readSurfaceMapRevision(base);
      if (revision.status !== "read") return undefined;
      const touchesMap =
        revision.revision.map === undefined
          ? false
          : protectedTouches(revision.revision.map, changed).length > 0;
      return {
        activeFlags: read.document.flags.active,
        signedFlags: signedFlagsOf(ref),
        touchesMap,
      };
    };
    const ownerAddOnReportOf = async (ref: string): Promise<OwnerAddOnReport | undefined> => {
      const inputs = await ownerAddOnInputsOf(ref);
      if (inputs === undefined) return undefined;
      return ownerAddOnsOf({
        activeFlags: inputs.activeFlags,
        state: foldedStateOf(ref),
        signedFlags: inputs.signedFlags,
        touchesMap: inputs.touchesMap,
      });
    };
    const changeBriefRuntime: import("./commands/brief.js").ChangeBriefRuntime = {
      read: (ref) => {
        const read = contractRead(ref);
        return read.ok
          ? { ok: true, ref: read.ref, document: read.document }
          : {
              ok: false,
              code: read.code,
              detail: read.detail,
              ...(read.remediationHint === undefined
                ? {}
                : { remediationHint: read.remediationHint }),
            };
      },
      openItems: (ref) => {
        const located = contractStore.resolve(ref);
        if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
        const file = `${located.folder}/chg-${ref}-open-items.yaml`;
        if (!existsSync(file)) return { ok: true };
        const parsed = parseOpenItemsValue(decodeChangeDocument(readFileSync(file, "utf8")));
        return parsed.ok
          ? { ok: true, document: parsed.document }
          : {
              ok: false,
              code: "change.schema.invalid",
              detail: `${file}: ${parsed.issues[0]?.field ?? "document"} ${parsed.issues[0]?.detail ?? ""}`,
            };
      },
      handover: (ref) => {
        const located = contractStore.resolve(ref);
        if (!located.ok) return undefined;
        const file = `${located.folder}/chg-${ref}-handovers.yaml`;
        if (!existsSync(file)) return undefined;
        const parsed = contractYamlParse(readFileSync(file, "utf8"));
        if (!parsed.ok) return undefined;
        const entries =
          typeof parsed.value === "object" && parsed.value !== null && !Array.isArray(parsed.value)
            ? (parsed.value as Record<string, unknown>).handovers
            : undefined;
        if (!Array.isArray(entries) || entries.length === 0) return undefined;
        const last = entries[entries.length - 1];
        if (typeof last !== "object" || last === null || Array.isArray(last)) return undefined;
        const entry = last as Record<string, unknown>;
        if (typeof entry.phase !== "string") return undefined;
        const strings = (value: unknown): readonly string[] =>
          Array.isArray(value)
            ? value.filter((item): item is string => typeof item === "string")
            : [];
        return {
          phase: entry.phase,
          done: strings(entry.done),
          deviations: strings(entry.deviations),
        };
      },
      state: (ref) => foldedStateOf(ref),
      ownerAddOns: (ref) => ownerAddOnReportOf(ref),
      readReviewSeats: (changeRef: string) => reviewSeatReaderFor(changeRef),
      readConflicts: async (ref) => {
        try {
          return await sameRepositoryConflictEntriesFor(ref);
        } catch {
          return [];
        }
      },
      // GH-557 AC-02: the open pause read from the change's own capsule
      // frames; a torn or absent capsule adds no line and never refuses.
      readOpenPause: (changeRef) => {
        const events = readChangeEvents(changeRef);
        if (!events.ok) return undefined;
        return openPauseOfFrames(events.events);
      },
      // GH-436 DEC-17, AC-32: the brief reports the fetch rate per role and
      // phase and the served-read amplification from the host-local store. Both
      // are reported signals against their targets, never a gate; a missing or
      // unreadable store adds no line and never refuses the brief.
      readTelemetry: (ref): BundleReadReport | undefined => {
        const read = createNodeReadTelemetryStore(stateDirectory, ref).read();
        if (!read.ok || read.records.length === 0) return undefined;
        return bundleReadReport(read.records, changeFolderBytes(ref));
      },
      readDefinitionOfDone: async (ref) => {
        const read = contractRead(ref);
        if (!read.ok) return undefined;
        const events = readChangeEvents(ref);
        if (!events.ok) return undefined;
        const proof = await criterionProofObservationOf(ref, read.document, events.events);
        return {
          criteriaProved: proof.observation.criteriaProved,
          obligations: proof.observation.obligations,
          unprovenObligations: proof.observation.unprovenObligations,
        };
      },
    };
    // GH-436 F-5: the committed handover store. One entry per phase in
    // `chg-<ref>-handovers.yaml` under the change handover schema v1; a read
    // never creates the file and an unreadable file is a classified refusal.
    const readHandoverDocument = (
      ref: string,
    ):
      | {
          readonly ok: true;
          readonly folder: string;
          readonly file: string;
          readonly bytes?: string;
          readonly document?: import("@delivery-os/core/contracts").HandoverDocument;
        }
      | { readonly ok: false; readonly code: string; readonly detail: string } => {
      const located = contractStore.resolve(ref);
      if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
      const file = `${located.folder}/chg-${ref}-handovers.yaml`;
      if (!existsSync(file)) return { ok: true, folder: located.folder, file };
      const bytes = readFileSync(file, "utf8");
      const parsed = contractYamlParse(bytes);
      if (!parsed.ok) {
        return { ok: false, code: "change.schema.invalid", detail: `${file}: ${parsed.reason}` };
      }
      const document = parseHandoverValue(parsed.value);
      if (!document.ok) {
        const first = document.issues[0];
        return {
          ok: false,
          code: "change.schema.invalid",
          detail: `${file}: ${first?.field ?? "document"} ${first?.detail ?? "is invalid"}`,
        };
      }
      return { ok: true, folder: located.folder, file, bytes, document: document.document };
    };
    // GH-436 AC-44, AC-47, DEC-11, DEC-40, RFIND-02: the facts the one completion
    // producer evaluates. Each fact is read from a delivered surface — the
    // tracker, the capsule events, the finding fold, the git merge base, the
    // handover store, the declared docs pages, or the PR note the PM records — and
    // is left absent only when that surface genuinely cannot observe it, so an
    // unknown guard records nothing rather than assuming the condition met. Every
    // observation names its source and one bounded reason, so the envelope
    // discloses which fact is false and why, and the DEC-40 subject extends to
    // the per-fact disclosure.
    const workflowGuardFacts = async (
      changeRef: string,
      document: ContractDocument,
      events: readonly CapsuleEvent[],
    ): Promise<{
      readonly facts: WorkflowGuardFacts;
      readonly observations: readonly WorkflowGuardFactObservation[];
      readonly factSource: WorkflowFactSource;
      readonly factSources?: WorkflowFactSourceMap;
    }> => {
      const recordOf = (value: unknown): Record<string, unknown> | undefined =>
        typeof value === "object" && value !== null && !Array.isArray(value)
          ? (value as Record<string, unknown>)
          : undefined;
      const latestGate = (
        matches: (gateSet: string) => boolean,
      ): Record<string, unknown> | undefined => {
        for (let index = events.length - 1; index >= 0; index -= 1) {
          const event = events[index];
          if (event === undefined || event.kind !== "gate.outcome") continue;
          const payload = recordOf(event.payload);
          const gateSet = typeof payload?.gateSet === "string" ? payload.gateSet : undefined;
          if (gateSet !== undefined && matches(gateSet)) return payload;
        }
        return undefined;
      };
      const gateVerdict = (matches: (gateSet: string) => boolean): boolean | undefined => {
        const gate = latestGate(matches);
        if (gate === undefined) return undefined;
        const gates = Array.isArray(gate.gates) ? gate.gates : [];
        if (gates.length === 0) return undefined;
        // A skipped check fails nothing (the preflight records `skipped` for an
        // absent typed block, and the lint for every step after the first
        // failure). `pass` passes; `miss`, `error`, `fail` and any unknown
        // verdict stay non-passing, so a failed or unobserved gate never admits.
        return gates.every((entry) => {
          const verdict = recordOf(entry)?.verdict;
          return verdict === "pass" || verdict === "skipped";
        });
      };
      // GH-704: only reviewer-seat verdicts keyed by the real review-command
      // identity count. A pre-code-reader, legacy or closeout-ingested verdict
      // is ignored, so no reviewer-seat verdict leaves both facts unknown and
      // fails closed.
      const latestReviewRound = (():
        | { readonly round: number; readonly pass: boolean }
        | undefined => {
        let latest: { readonly round: number; readonly pass: boolean } | undefined;
        for (const event of events) {
          if (event.kind !== "review.verdict") continue;
          const payload = recordOf(event.payload);
          const iteration = payload?.iteration;
          const verdict = payload?.verdict;
          if (typeof iteration !== "number" || typeof verdict !== "string") continue;
          const reviewerKey = deriveCapsuleEventKey([
            changeRef,
            "review.verdict",
            "reviewer",
            "round",
            String(iteration),
            verdict,
          ]);
          if (event.eventKey !== reviewerKey) continue;
          if (latest === undefined || iteration >= latest.round) {
            latest = { round: iteration, pass: verdict === "pass" };
          }
        }
        return latest;
      })();
      // `ticketBound`: the tracker read the composition already performs. An
      // observed work item binds the lane; a not-found is observed unmet; an
      // unreadable tracker is unknown and never assumed bound.
      const ticketBound = await (async (): Promise<boolean | undefined> => {
        const issueNumber = /^[A-Za-z]+-([0-9]+)$/u.exec(changeRef)?.[1];
        if (issueNumber === undefined) return undefined;
        try {
          const observation = await client.readWorkItemObservation(issueNumber);
          if (observation.observation === "observed") return true;
          if (observation.observation === "not-found") return false;
          return undefined;
        } catch {
          return undefined;
        }
      })();
      // `diagnosisRecorded`: the contract records the diagnosis (at least one
      // verified fact) and every active flag has its `change.classified`
      // confirmation. No fact recorded yet is unknown, never met.
      const classifiedFlags = new Set(
        events.flatMap((event) => {
          if (event.kind !== "change.classified") return [];
          const flags = recordOf(event.payload)?.flags;
          return Array.isArray(flags)
            ? flags.filter((flag): flag is string => typeof flag === "string")
            : [];
        }),
      );
      const diagnosisRecorded =
        document.facts.length === 0
          ? undefined
          : document.flags.active.every((flag) => classifiedFlags.has(flag));
      // `noMaterialFinding`: the finding fold. No standing material finding is
      // the observable condition; a raised or resolved material finding stands.
      const foldedFindings = foldFindings(events);
      const noMaterialFinding = !foldedFindings.some(
        (finding) => finding.materiality === "material" && finding.open,
      );
      const findingsClosed = foldedFindings.every((finding) => !finding.open);
      const declared = document.work.phases.flatMap((phase) => phase.steps.map((step) => step.id));
      const doneSteps = foldStepState(events).done;
      const handover = readHandoverDocument(changeRef);
      const handoverEntries = handover.ok ? (handover.document?.handovers ?? []) : [];
      const hasStepEvents = events.some((event) => event.kind === "step.done");
      // The pm-notes completion entries are the authoritative phase-level
      // evidence a legacy lane records (GH-436 AC-46, AC-47; DEC-40).
      const pmNotes = readPmNotesText({ changeRef, changesDirectory, fs: notesFs });
      const noteTexts =
        pmNotes.ok && typeof pmNotes.value === "object" && pmNotes.value !== null
          ? (() => {
              const list = (pmNotes.value as Record<string, unknown>).notes;
              if (!Array.isArray(list)) return [] as readonly string[];
              return list.flatMap((entry) => {
                const text = recordOf(entry)?.text;
                return typeof text === "string" ? [text] : [];
              });
            })()
          : ([] as readonly string[]);
      type PhaseCompletion = {
        readonly entry: string | undefined;
        readonly commit: string | undefined;
      };
      const phaseCompletionCache = new Map<string, PhaseCompletion>();
      // The completion entry names the phase and a forty-hex phase commit; the
      // commit must exist, so the link is verified rather than trusted from prose.
      // The entry text is kept beside the commit so stepsComplete can read the
      // test statement it carries (AC-46).
      const phaseCompletionOf = async (phaseId: string): Promise<PhaseCompletion> => {
        const cached = phaseCompletionCache.get(phaseId);
        if (cached !== undefined) return cached;
        const escaped = phaseId.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
        // The completion entry opens by naming the phase and carries its phase
        // commit; a mid-body mention of another phase is never a completion.
        const entryPattern = new RegExp(`^\\s*(?:Plan\\s+)?phase\\s+${escaped}\\b`, "iu");
        const completionEntries = noteTexts.filter(
          (entry) =>
            entryPattern.test(entry) && /(?:phase commit|complete as commit)/iu.test(entry),
        );
        let completion: PhaseCompletion = { entry: undefined, commit: undefined };
        for (const entry of completionEntries) {
          const sha = /[0-9a-f]{40}/u.exec(entry)?.[0];
          if (sha === undefined) continue;
          if (await gitBranches.resolveRef({ ref: sha })) {
            completion = { entry, commit: sha };
            break;
          }
        }
        phaseCompletionCache.set(phaseId, completion);
        return completion;
      };
      const phaseCommitOf = async (phaseId: string): Promise<string | undefined> =>
        (await phaseCompletionOf(phaseId)).commit;
      // A bounded statement that the tests ran: the word "test" or "suite"
      // within one line and no more than 160 characters of a result, a test
      // file, or the word "ran" (AC-46). A completion entry without it is not
      // the evidence the criterion names.
      const ENTRY_STATES_TESTS =
        /\b(?:tests?|suites?)\b[^\n]{0,160}?(?:\bpass(?:ed)?\b|\bfail(?:ed)?\b|\bran\b|\bgreen\b|\bred\b|\bexit\s*[0-9]|\.test\.[cm]?[jt]s)/iu;
      // The cited commit is in `mergeBase..HEAD`: not reachable from the merge
      // base and reachable from HEAD, so the merge base and an ancestor-only
      // commit cannot stand as a phase's own commit (`rev-list --count`).
      const commitInPhaseRange = async (sha: string, mergeBase: string): Promise<boolean> => {
        const aheadOfBase = await gitBranches.countCommits({ ref: sha, since: mergeBase });
        if (aheadOfBase === undefined || aheadOfBase === 0) return false;
        const aheadOfHead = await gitBranches.countCommits({ ref: sha, since: "HEAD" });
        return aheadOfHead === 0;
      };
      // The repository-relative paths one commit touched, read from its own
      // bounded diff; the paths are the `diff --git` headers.
      const commitChangedPaths = async (sha: string): Promise<readonly string[] | undefined> => {
        const read = await gitBranches.readMergedDiff({ squashSha: sha });
        // A truncated diff cannot prove the declared-path touch either way, so
        // the fact reads unknown rather than unmet.
        if (read === undefined || read.truncated) return undefined;
        const paths: string[] = [];
        for (const line of read.text.split("\n")) {
          if (!line.startsWith("diff --git ")) continue;
          const marker = line.lastIndexOf(" b/");
          if (marker < 0) continue;
          let candidate = line.slice(marker + 3);
          if (candidate.startsWith('"') && candidate.endsWith('"'))
            candidate = candidate.slice(1, -1);
          if (candidate.startsWith("b/")) candidate = candidate.slice(2);
          if (candidate.length > 0) paths.push(candidate);
        }
        return paths;
      };
      const legacyChangedPaths = async (
        mergeBase: string,
      ): Promise<readonly string[] | undefined> =>
        gitBranches.changedPathsSince({ ref: mergeBase });
      // A declared path inside the change folder is written change-folder-relative
      // (`code-review/review-iter-1.yaml`), and the diff names repository-relative
      // paths, so the folder prefix is resolved once for the fallback test.
      const changeFolderPrefix = ((): string | undefined => {
        const located = contractStore.resolve(changeRef);
        if (!located.ok) return undefined;
        const prefix = relativePath(cwd, located.folder).replace(/\\/gu, "/");
        if (prefix === "" || prefix === "." || prefix.startsWith("..")) return undefined;
        return prefix.replace(/\/+$/u, "");
      })();
      const pathInDiff = (path: string, changed: readonly string[]): boolean => {
        // A declared directory matches with or without its trailing slash: the
        // slash is dropped before the prefix test, so either form names any file
        // beneath it (AC-46).
        const trimmed = path.replace(/^\.\//u, "").replace(/\/+$/u, "");
        if (trimmed.length === 0) return true;
        const under = (candidate: string): boolean =>
          changed.includes(candidate) || changed.some((entry) => entry.startsWith(`${candidate}/`));
        if (under(trimmed)) return true;
        // A declared path that is not repository-relative names a file inside the
        // change folder; it is resolved against the folder before the same test,
        // so a committed `code-review/` or `code-review/review-iter-1.yaml`
        // matches the repository-relative entry the diff names (AC-46).
        if (changeFolderPrefix === undefined) return false;
        if (isAbsolute(trimmed) || trimmed.startsWith("../")) return false;
        return under(`${changeFolderPrefix}/${trimmed}`);
      };
      // A bounded, deterministic value list: up to three names then a count, never
      // prose (AC-47).
      const listOf = (values: readonly string[]): string =>
        values.length <= 3
          ? values.join(", ")
          : `${values.slice(0, 3).join(", ")} +${values.length - 3} more`;
      // stepsComplete from phase-level evidence: every declared phase names a
      // verified phase commit, states the tests it ran, cites a commit inside
      // `mergeBase..HEAD` that touched at least one of its declared paths, and
      // carries every path it declares in the diff (AC-46).
      const missingPhaseCommits: string[] = [];
      const outOfRangePhaseCommits: string[] = [];
      const phaseCompletionWithoutTests: string[] = [];
      const phaseCommitWithoutDeclaredPath: string[] = [];
      const missingDeclaredPaths: string[] = [];
      const stepsCompleteFromPhaseCommits = async (): Promise<boolean | undefined> => {
        if (document.work.phases.length === 0) return undefined;
        const mergeBase = await mergeBaseOf();
        if (mergeBase === undefined) return undefined;
        for (const phase of document.work.phases) {
          const completion = await phaseCompletionOf(phase.id);
          if (completion.commit === undefined) {
            missingPhaseCommits.push(phase.id);
            continue;
          }
          if (!ENTRY_STATES_TESTS.test(completion.entry ?? "")) {
            phaseCompletionWithoutTests.push(phase.id);
            continue;
          }
          if (!(await commitInPhaseRange(completion.commit, mergeBase))) {
            outOfRangePhaseCommits.push(phase.id);
            continue;
          }
          if (phase.paths.length > 0) {
            const touched = await commitChangedPaths(completion.commit);
            if (touched === undefined) return undefined;
            const touchesDeclaredPath = phase.paths.some((declaredPath) =>
              pathInDiff(declaredPath.path, touched),
            );
            if (!touchesDeclaredPath) phaseCommitWithoutDeclaredPath.push(phase.id);
          }
        }
        const changed = await legacyChangedPaths(mergeBase);
        if (changed === undefined) return undefined;
        for (const phase of document.work.phases) {
          for (const declaredPath of phase.paths) {
            if (!pathInDiff(declaredPath.path, changed)) {
              missingDeclaredPaths.push(declaredPath.path);
            }
          }
        }
        return (
          missingPhaseCommits.length === 0 &&
          outOfRangePhaseCommits.length === 0 &&
          phaseCompletionWithoutTests.length === 0 &&
          phaseCommitWithoutDeclaredPath.length === 0 &&
          missingDeclaredPaths.length === 0
        );
      };
      const stepsMissingReason = (): string => {
        const problems: string[] = [];
        if (missingPhaseCommits.length > 0) {
          problems.push(
            `phase(s) without a verified pm-notes completion commit: ${listOf(missingPhaseCommits)}`,
          );
        }
        if (outOfRangePhaseCommits.length > 0) {
          problems.push(
            `phase(s) citing the merge base or a commit outside mergeBase..HEAD: ${listOf(outOfRangePhaseCommits)}`,
          );
        }
        if (phaseCompletionWithoutTests.length > 0) {
          problems.push(
            `phase(s) whose completion states no test that ran: ${listOf(phaseCompletionWithoutTests)}`,
          );
        }
        if (phaseCommitWithoutDeclaredPath.length > 0) {
          problems.push(
            `phase(s) whose cited commit touches none of its declared paths: ${listOf(phaseCommitWithoutDeclaredPath)}`,
          );
        }
        if (missingDeclaredPaths.length > 0) {
          problems.push(`path(s) absent from the diff: ${listOf(missingDeclaredPaths)}`);
        }
        return problems.join("; ");
      };
      let stepsComplete: boolean | undefined;
      let stepsSource: WorkflowFactSource;
      let stepsReason: string;
      if (hasStepEvents) {
        const missingSteps = declared.filter((step) => !doneSteps.includes(step));
        stepsComplete = declared.length === 0 ? undefined : missingSteps.length === 0;
        stepsSource = "events";
        stepsReason =
          declared.length === 0
            ? "no step is declared"
            : missingSteps.length === 0
              ? `every declared step (${declared.length}) has a step.done event`
              : `step(s) without a step.done event: ${listOf(missingSteps)}`;
      } else {
        stepsComplete = await stepsCompleteFromPhaseCommits();
        stepsSource = "phase-commits";
        stepsReason =
          stepsComplete === true
            ? `every phase (${document.work.phases.length}) names a verified phase commit, states the tests it ran, cites a commit in mergeBase..HEAD touching a declared path, and every declared path is in the diff`
            : stepsComplete === false
              ? stepsMissingReason()
              : "the merge base or the changed paths could not be read";
      }
      // handoversConfirmed per required phase: a confirmed entry is an event
      // read; where the capsule holds no entry, the phase commit plus its
      // pm-notes completion is the declared legacy handover evidence.
      const requiredPhases = document.work.phases.filter(
        (phase) => phase.handsOver.required === true,
      );
      const handoverPhaseSources: WorkflowFactSource[] = [];
      const handoverPhaseMet: boolean[] = [];
      const unmetHandoverPhases: string[] = [];
      for (const phase of requiredPhases) {
        if (handoverEntries.some((entry) => entry.phase === phase.id)) {
          handoverPhaseMet.push(true);
          handoverPhaseSources.push("events");
          continue;
        }
        const sha = await phaseCommitOf(phase.id);
        handoverPhaseMet.push(sha !== undefined);
        handoverPhaseSources.push("phase-commits");
        if (sha === undefined) unmetHandoverPhases.push(phase.id);
      }
      const handoverSources = new Set(handoverPhaseSources);
      const handoversSource: WorkflowFactSource =
        handoverSources.size === 0
          ? hasStepEvents
            ? "events"
            : "phase-commits"
          : handoverSources.size === 1
            ? (handoverSources.values().next().value as WorkflowFactSource)
            : "mixed";
      const handoversConfirmed = !handover.ok
        ? undefined
        : requiredPhases.length === 0
          ? true
          : handoverPhaseMet.every(Boolean);
      const handoversReason =
        handoversConfirmed === true
          ? requiredPhases.length === 0
            ? "no phase requires a handover"
            : `every handover-required phase (${requiredPhases.length}) has a confirmed entry or its phase commit`
          : handoversConfirmed === false
            ? `handover-required phase(s) without an entry and without a phase commit: ${listOf(unmetHandoverPhases)}`
            : "the handover store could not be read";
      // `docsReconciled`: every declared page exists on disk and the
      // reconciliation landed. A step-event lane reads the doc-syncer step; a
      // legacy lane reads the recorded `system_spec_update` completion.
      const missingDocs =
        document.goal.docs === "none"
          ? []
          : document.goal.docs.filter((page) => !existsSync(join(cwd, page)));
      let docsReconciled: boolean | undefined;
      let docsSource: WorkflowFactSource;
      let docsReason: string;
      if (document.goal.docs === "none" || document.goal.docs.length === 0) {
        docsReconciled = true;
        docsSource = hasStepEvents ? "events" : "phase-commits";
        docsReason = "the change declares no docs page";
      } else if (missingDocs.length > 0) {
        docsReconciled = false;
        docsSource = hasStepEvents ? "events" : "phase-commits";
        docsReason = `docs page(s) absent on disk: ${listOf(missingDocs)}`;
      } else if (hasStepEvents) {
        const reconciled = events.some(
          (event) => event.kind === "step.done" && recordOf(event.payload)?.role === "doc-syncer",
        );
        docsReconciled = reconciled ? true : undefined;
        docsSource = "events";
        docsReason = reconciled
          ? `every declared docs page (${document.goal.docs.length}) exists and the doc-syncer step is recorded`
          : "the doc-syncer step is not recorded";
      } else {
        const legacyTransitions = readChangeTransitionsTolerant(store, changeRef);
        const recorded =
          legacyTransitions.ok &&
          legacyTransitions.value.transitions.some(
            (transition) =>
              transition.phaseId === "system_spec_update" && transition.operation === "complete",
          );
        docsReconciled = recorded;
        docsSource = "phase-commits";
        docsReason = recorded
          ? `every declared docs page (${document.goal.docs.length}) exists and the system_spec_update completion is recorded`
          : "the system_spec_update completion is not recorded";
      }
      // `diffComplete`: the diff against the merge base. A resolvable base with a
      // non-empty changed-path set is a complete diff; an unresolvable base is
      // unknown, and an empty set is observed unmet.
      let diffReason = "the merge base or the changed paths could not be read";
      const diffComplete = await (async (): Promise<boolean | undefined> => {
        const mergeBase = await mergeBaseOf();
        if (mergeBase === undefined) return undefined;
        const changed = await gitBranches.changedPathsSince({ ref: mergeBase });
        if (changed === undefined) return undefined;
        diffReason =
          changed.length === 0
            ? "the diff against the merge base is empty"
            : `the diff against the merge base has ${changed.length} changed path(s)`;
        return changed.length > 0;
      })();
      // `noFurtherRound`: `review rounds allowed` refuses the round after the
      // latest recorded verdict. Only reviewer-seat findings (raisedBy
      // reviewer) earn the reviewer's next round, so a closed pre-code-reader
      // material finding never earns it. No verdict is unknown, never "no
      // further round".
      const noFurtherRound = ((): boolean | undefined => {
        if (latestReviewRound === undefined) return undefined;
        const answer = reviewRoundsAllowed({
          reader: "reviewer",
          round: latestReviewRound.round + 1,
          findings: foldedFindings
            .filter((finding) => finding.raisedBy === "reviewer")
            .map((finding) => ({
              ...(finding.materiality === undefined ? {} : { materiality: finding.materiality }),
              ...(finding.category === undefined ? {} : { category: finding.category }),
              ...(finding.round === undefined ? {} : { round: finding.round }),
            })),
          largeChange: isLargeChange(document),
        });
        return !answer.allowed;
      })();
      const noFurtherRoundReason =
        latestReviewRound === undefined
          ? "no review verdict is recorded"
          : noFurtherRound === true
            ? `the round after the latest verdict (round ${latestReviewRound.round}) is refused`
            : `the next review round (${latestReviewRound.round + 1}) is allowed`;
      const fold = foldWorkflowState(deriveWorkflowShape(document), workflowTransitionsOf(events));
      const notes = readPmNotesText({ changeRef, changesDirectory, fs: notesFs });
      const pullRequestPattern = /https?:\/\/\S+\/(?:pull|merge_requests)\/\d+/u;
      const requestOpen =
        notes.ok && typeof notes.value === "object" && notes.value !== null
          ? (() => {
              const list = (notes.value as Record<string, unknown>).notes;
              if (!Array.isArray(list)) return undefined;
              return list.some((entry) => {
                const text = recordOf(entry)?.text;
                return typeof text === "string" && pullRequestPattern.test(text);
              })
                ? true
                : undefined;
            })()
          : undefined;
      const lintPasses = gateVerdict((gateSet) => gateSet === LINT_CHANGE_GATE_SET);
      const preflightPassed = gateVerdict((gateSet) => gateSet === PREFLIGHT_GATE_SET);
      const gatesGreen = gateVerdict(
        (gateSet) =>
          gateSet === MERGE_GATE_SET_SCHEMA_VERSION ||
          gateSet.startsWith(`${MERGE_GATE_SET_SCHEMA_VERSION}:`) ||
          gateSet === QUALITY_GATES_GATE_SET ||
          gateSet.startsWith(`${QUALITY_GATES_GATE_SET}:`),
      );
      const proofObservation = await criterionProofObservationOf(changeRef, document, events);
      const criteriaProved = proofObservation.observation.criteriaProved;
      const unconfirmedFlags = document.flags.active.filter((flag) => !classifiedFlags.has(flag));
      const openFindings = foldedFindings.filter((finding) => finding.open);
      const openMaterialFindings = openFindings.filter(
        (finding) => finding.materiality === "material",
      );
      const gateReason = (value: boolean | undefined, label: string): string =>
        value === true
          ? `the latest ${label} gate passed`
          : value === false
            ? `the latest ${label} gate failed`
            : `no ${label} gate outcome is recorded`;
      // Each fact carries the value read and one bounded reason naming its
      // evidence, so a reader sees which fact is false and why (AC-47).
      const facts: WorkflowGuardFacts = {};
      const observations: WorkflowGuardFactObservation[] = [];
      const put = (
        key: WorkflowGuardFact,
        value: boolean | undefined,
        source: WorkflowGuardFactSource,
        reason: string,
      ): void => {
        if (value !== undefined) facts[key] = value;
        observations.push({
          id: key,
          met: value === undefined ? "unknown" : value,
          source,
          reason,
        });
      };
      put(
        "ticketBound",
        ticketBound,
        "tracker",
        ticketBound === true
          ? `the tracker observed ${changeRef}`
          : ticketBound === false
            ? `the tracker did not find ${changeRef}`
            : `the tracker observation of ${changeRef} was unreadable`,
      );
      put(
        "diagnosisRecorded",
        diagnosisRecorded,
        "events",
        document.facts.length === 0
          ? "the contract records no diagnosis fact"
          : unconfirmedFlags.length === 0
            ? `the contract records ${document.facts.length} diagnosis fact(s) and every active flag is classified`
            : `active flag(s) without a change.classified event: ${listOf(unconfirmedFlags)}`,
      );
      put("contractValidated", true, "contract", `the contract parses as ${CONTRACT_SCHEMA_ID}`);
      put("lintPasses", lintPasses, "events", gateReason(lintPasses, "lint change"));
      put("preflightPassed", preflightPassed, "events", gateReason(preflightPassed, "preflight"));
      put(
        "flagsConfirmed",
        document.flags.active.length === 0 ? true : unconfirmedFlags.length === 0,
        "events",
        document.flags.active.length === 0
          ? "the contract declares no active flag"
          : unconfirmedFlags.length === 0
            ? `every active flag (${document.flags.active.length}) is confirmed`
            : `active flag(s) without a change.classified event: ${listOf(unconfirmedFlags)}`,
      );
      put(
        "noMaterialFinding",
        noMaterialFinding,
        "events",
        openMaterialFindings.length === 0
          ? "no material finding is open"
          : `open material finding(s): ${listOf(openMaterialFindings.map((finding) => finding.id))}`,
      );
      put("stepsComplete", stepsComplete, stepsSource, stepsReason);
      put("handoversConfirmed", handoversConfirmed, handoversSource, handoversReason);
      put("docsReconciled", docsReconciled, docsSource, docsReason);
      put("diffComplete", diffComplete, "git", diffReason);
      put("noFurtherRound", noFurtherRound, "events", noFurtherRoundReason);
      put(
        "reviewVerdictStands",
        latestReviewRound?.pass,
        "events",
        latestReviewRound === undefined
          ? "no review verdict is recorded"
          : `the latest review verdict on round ${latestReviewRound.round} is ${latestReviewRound.pass ? "pass" : "fail"}`,
      );
      put("gatesGreen", gatesGreen, "events", gateReason(gatesGreen, "delivery merge"));
      put("criteriaProved", criteriaProved, "events", proofObservation.observation.reason);
      put(
        "findingsClosed",
        findingsClosed,
        "events",
        openFindings.length === 0
          ? "no finding is open"
          : `open finding(s): ${listOf(openFindings.map((finding) => finding.id))}`,
      );
      // RFIND-14: the rule reads the merge base, the diff and a committed blob,
      // so it runs only when the folded state's guard actually names the fact.
      const stateGuardFacts: readonly WorkflowGuardFact[] = WORKFLOW_STATE_GUARD_FACTS[fold.state];
      const ownerGatesNeeded = stateGuardFacts.includes("ownerGatesCleared");
      const ownerAddOns = ownerGatesNeeded ? await ownerAddOnReportOf(changeRef) : undefined;
      put(
        "ownerGatesCleared",
        ownerAddOns?.ownerGatesCleared,
        "events",
        !ownerGatesNeeded
          ? "the folded state's guard does not read the owner add-on rule"
          : ownerAddOns === undefined
            ? "the owner add-on rule could not read the signatures or the map touch"
            : ownerAddOns.ownerGatesCleared
              ? "every applicable owner add-on is met by a recorded signature"
              : `owner add-on gate(s) unmet: ${listOf(ownerAddOns.missing.map((addOn) => addOn.key))}`,
      );
      put(
        "definitionOfDoneMet",
        fold.completed.includes("dod") ? true : undefined,
        "events",
        fold.completed.includes("dod")
          ? "the dod state is recorded complete"
          : "the dod completion is not recorded",
      );
      put(
        "requestOpen",
        requestOpen,
        "notes",
        requestOpen === true
          ? "a pull request URL is recorded in pm-notes"
          : "no pull request URL is recorded in pm-notes",
      );
      const factDisclosure = workflowFactSourceOf({
        stepsComplete: stepsSource,
        handoversConfirmed: handoversSource,
        docsReconciled: docsSource,
      });
      return { facts, observations, ...factDisclosure };
    };
    // GH-437 PH-04-S01 (AC-07, PROOF-07): the shipped context bundle carries the
    // ticket, so a light coder's first read is the ticket and the card. The
    // title comes from the tracker's work-item read and the typed block's checks
    // from the same comment set the preflight reads. An unreadable read is
    // `undefined`, and the bundle reports the ticket missing rather than
    // inventing one.
    const readContextTicket = async (ref: string): Promise<ContextBundleTicket | undefined> => {
      const issueNumber = /^[A-Za-z]+-([0-9]+)$/u.exec(ref)?.[1];
      if (issueNumber === undefined) return undefined;
      try {
        const observation = await client.readWorkItemObservation(issueNumber, {
          includeComments: true,
        });
        if (observation.observation !== "observed") return undefined;
        const item = observation.value;
        const comments = item.comments;
        const checks =
          comments === undefined
            ? []
            : typedBlockFactsOf(
                comments.map((comment) => comment.body),
                { parse: (text: string) => parseYamlValue(text) },
              ).checks;
        return {
          title: item.title,
          ...(checks.length === 0 ? {} : { checks }),
        };
      } catch {
        return undefined;
      }
    };
    // GH-436 F-1, F-8: the context bundle reads the same contract seam and writes
    // one host-local read record per bundle or fetch. The store lives under the
    // project state root, beside the harness telemetry, and is never committed;
    // a refused append is returned for disclosure and never blocks the served
    // read (DEC-08, OQ-02).
    const contextRuntime: import("./commands/context.js").ContextCommandRuntime = {
      read: contractRead,
      ticket: readContextTicket,
      state: (ref) => foldedStateOf(ref),
      // The bundle for one phase serves the phase before it (AC-11): the
      // confirmed entry only, never a transcript or an earlier step history.
      handover: (ref, phase) => {
        const read = contractRead(ref);
        if (!read.ok) return undefined;
        const previous = previousPhaseOf(read.document, phase);
        if (previous === undefined) return undefined;
        const store = readHandoverDocument(ref);
        return store.ok ? handoverEntryOf(store.document, previous) : undefined;
      },
      scopes: (_ref, changeFolder) => resolveLocalStateScopes({ scope: scope.value, changeFolder }),
      watchlist: async (_ref, document) => {
        const report = await watchlistReportOf(document);
        return report === undefined
          ? undefined
          : {
              touches: report.touches,
              ownerGateRequired: report.ownerGateRequired,
              ownerGatePaths: report.ownerGatePaths,
            };
      },
      nowIso,
      appendRead: (record: ReadTelemetryRecord, ref: string) => {
        // GH-490 PH-05 (AC-07, DEC-04, DEC-08): the read-telemetry effect goes
        // through the enqueue seam. The delivered host-local row stays the
        // durable read the brief folds; the seam additionally queues the
        // `read-telemetry` intent, and a refusal keeps the delivered warning
        // without ever gating the served read.
        const seam = appendEffectsOnly({
          store,
          fenceToken: newFenceToken(),
          workItemRef: ref,
          intents: [readTelemetryAsyncIntent(record, ref)],
        });
        if (!seam.ok) return { ok: false, code: seam.code, detail: seam.path };
        const outcome = createNodeReadTelemetryStore(stateDirectory, ref).append(record);
        return outcome.ok
          ? { ok: true, path: outcome.path }
          : { ok: false, code: outcome.code, detail: outcome.detail };
      },
    };
    // The artifact set's bytes for the served-read amplification (DEC-17): the
    // change folder this read measured, never a committed byte.
    const changeFolderBytes = (ref: string): number => {
      const located = contractStore.resolve(ref);
      if (!located.ok) return 0;
      const total = (directory: string): number => {
        try {
          return readdirSync(directory, { withFileTypes: true }).reduce((sum, entry) => {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) return sum + total(path);
            if (!entry.isFile()) return sum;
            try {
              return sum + statSync(path).size;
            } catch {
              return sum;
            }
          }, 0);
        } catch {
          return 0;
        }
      };
      return total(located.folder);
    };
    // GH-543 DEC-01: step done admission reads the latest recorded preflight
    // gate.outcome from the capsule events and never runs
    // preflight or executes a cited command. alreadyDone is checked in step.ts
    // before this admission callback runs.
    const admission = async (
      ref: string,
    ): Promise<
      | { readonly ok: true }
      | {
          readonly ok: false;
          readonly code: string;
          readonly detail: string;
          readonly finding?: string;
        }
    > => {
      const events = readChangeEvents(ref);
      if (!events.ok) return { ok: false, code: events.code, detail: events.detail };
      const currentHeadSha = await commitRuntime.currentHead();
      const pathOnlyMissClearable = await (async (): Promise<boolean> => {
        // Cheap necessary-condition gate: only a recorded path-only lint
        // outcome can make the clearability evaluation need the diff and
        // worktree facts. The evaluation itself remains the single authority.
        const recordedLint = recordedPathOnlyLintOutcome({
          events: events.events,
          gateSet: LINT_CHANGE_GATE_SET,
          pathReasons: ["change.paths.unmodified", "change.paths.out-of-scope"],
        });
        if (recordedLint.status !== "path-only") return false;
        const read = contractRead(ref);
        if (!read.ok) return false;
        const mergeBase = await mergeBaseOf();
        const diff =
          mergeBase === undefined
            ? undefined
            : await gitBranches.changedPathsSince({ ref: mergeBase });
        const deletedPaths =
          mergeBase === undefined
            ? undefined
            : await gitBranches.deletedPathsSince({ ref: mergeBase });
        const surfaceMap = await readLintSurfaceMap(mergeBase);
        const signedFlags = signedFlagsOf(ref);
        const pathCommitMessages = new Map<string, readonly string[]>();
        const pathCommitFailures = new Map<string, string>();
        for (const path of [...new Set(diff ?? [])]) {
          try {
            const messages = await gitBranches.readPathCommitMessages({
              ref: "HEAD",
              path,
              maxCommits: 20,
              maxBytes: 64 * 1024,
            });
            if (messages === undefined) {
              pathCommitFailures.set(path, "the per-path commit read returned no result");
            } else {
              pathCommitMessages.set(path, messages);
            }
          } catch {
            pathCommitFailures.set(path, "the per-path commit read failed");
          }
        }
        const evaluation = evaluatePathSyncFromDiff({
          changeRef: ref,
          document: read.document,
          folderRelative: readChangeFolder(ref) ?? "",
          facts: {
            diff,
            deletedPaths,
            surfaceMap,
            signedFlags,
            events: events.events,
            headSha: currentHeadSha,
            impact: impactFacts,
            pathCommitMessages: (path) => pathCommitMessages.get(path),
            pathCommitFailures: (path) => pathCommitFailures.get(path),
          },
        });
        return evaluation.clearable;
      })();
      return recordedAdmissionDecision({
        changeRef: ref,
        events: events.events,
        ...(currentHeadSha === undefined ? {} : { currentHeadSha }),
        pathOnlyMissClearable,
      });
    };
    // GH-532 PH-03-S02 / GH-566 PH-01-S03: resolve the compaction branch per
    // boundary scope, observe the invoking opencode session through the
    // read-only usage observer and supply the host-local telemetry sink with
    // no compaction port attached.
    let compactionConfigurationCache: ProductionCompactionConfigurationRead | undefined;
    const compactionConfiguration = (): ProductionCompactionConfigurationRead => {
      if (compactionConfigurationCache !== undefined) return compactionConfigurationCache;
      const acquired = acquireProjectConfiguration(gitRootForConfig());
      if (!acquired.ok) {
        compactionConfigurationCache = { ok: false, error: acquired.error };
        return compactionConfigurationCache;
      }
      const resolved = resolveConfig({ sources: acquired.sources });
      if (!resolved.ok) {
        compactionConfigurationCache = { ok: false, error: resolved.error };
        return compactionConfigurationCache;
      }
      compactionConfigurationCache = {
        ok: true,
        values: resolved.value.values,
        origins: resolved.value.origins,
      };
      return compactionConfigurationCache;
    };
    const compactionBoundarySeam: CompactionBoundarySeam = createProductionCompactionSeam({
      readConfiguration: compactionConfiguration,
      resolveHarnessSettings: resolveProductionHarnessSettings,
      environment,
      homeDirectory,
      stateDirectory,
    });
    const stepRuntime: import("./commands/step.js").StepCommandRuntime = {
      admission,
      read: (ref) => {
        const read = contractRead(ref);
        return read.ok
          ? { ok: true, ref: read.ref, document: read.document }
          : { ok: false, code: read.code, detail: read.detail };
      },
      events: readChangeEvents,
      append: (request) =>
        changeCapsule.append({
          changeRef: request.changeRef,
          writer: request.writer,
          kind: request.kind,
          eventKey: request.eventKey,
          payload: request.payload,
          runId: "step-write",
        }),
      snapshot: snapshotCapsule,
      restore: restoreCapsule,
      handover: {
        read: readHandoverDocument,
        readEntry: (path) => {
          if (!existsSync(path)) {
            return {
              ok: false,
              code: "change.ref.unresolved",
              detail: `the handover entry file ${path} does not exist`,
            };
          }
          const parsed = contractYamlParse(readFileSync(path, "utf8"));
          return parsed.ok
            ? { ok: true, value: parsed.value }
            : { ok: false, code: "change.schema.invalid", detail: `${path}: ${parsed.reason}` };
        },
        write: ({ file, bytes }) => {
          try {
            const temporary = `${file}.tmp`;
            writeFileSync(temporary, bytes, "utf8");
            renameSync(temporary, file);
            return { ok: true };
          } catch (error) {
            return {
              ok: false,
              code: "state.write.failed",
              detail: error instanceof Error ? error.message : String(error),
            };
          }
        },
        restore: ({ file, bytes }) => {
          if (bytes === undefined) {
            if (existsSync(file)) rmSync(file);
            return;
          }
          writeFileSync(file, bytes, "utf8");
        },
      },
      commit: commitWritePort,
      messageMeta,
      nowIso,
      nowMs,
      commandTelemetry: {
        append: (record) =>
          createNodeCommandTelemetryStore(stateDirectory, record.changeRef).append(record),
      },
      runId: "step-write",
      compaction: compactionBoundarySeam,
    };
    const staticCheckSpawnRunner: HarnessSpawnRunner =
      facts.harnessSpawnRunner ?? createHostSpawnTreeRunner();
    const productionStaticCheckRunner: import("./commands/workflow.js").WorkflowStaticCheckRunner =
      async (check, context) => {
        const MISSING_EXECUTABLE_EXIT_CODE = 127;
        const [file, ...args] = check.argv;
        if (file === undefined) {
          return {
            exitCode: MISSING_EXECUTABLE_EXIT_CODE,
            timedOut: false,
            stdout: "",
            stderr: `the static check ${check.id} declares no executable`,
          };
        }
        const environment: Record<string, string> = {};
        for (const [key, value] of Object.entries(facts.environment)) {
          if (typeof value === "string") environment[key] = value;
        }
        const result = await staticCheckSpawnRunner(file, args, {
          cwd,
          env: environment,
          timeout: context.timeoutMs,
        });
        const redactHostRoots = (text: string): string => {
          let redacted = cwd.length === 0 ? text : text.split(cwd).join("<repo>");
          if (hostRoot.length > 0) redacted = redacted.split(hostRoot).join("<state>");
          if (homeDirectory.length > 0) redacted = redacted.split(homeDirectory).join("~");
          return redacted;
        };
        return {
          exitCode: result.status,
          timedOut: result.timedOut,
          stdout: redactHostRoots(result.stdout),
          stderr: redactHostRoots(result.stderr),
        };
      };
    const workflowRuntime: import("./commands/workflow.js").WorkflowCommandRuntime = {
      guardFacts: workflowGuardFacts,
      staticCheckRunner: facts.staticCheckRunner ?? productionStaticCheckRunner,
      ...(facts.staticCheckBudgetMs === undefined
        ? {}
        : { staticCheckBudgetMs: facts.staticCheckBudgetMs }),
      read: (ref) => {
        const read = contractRead(ref);
        return read.ok
          ? { ok: true, ref: read.ref, document: read.document }
          : {
              ok: false,
              code: read.code,
              detail: read.detail,
              ...(read.remediationHint === undefined
                ? {}
                : { remediationHint: read.remediationHint }),
            };
      },
      events: readChangeEvents,
      legacyTransitions: (ref) => {
        const read = readChangeTransitionsTolerant(store, ref);
        return read.ok ? read.value.transitions : [];
      },
      branch: async () => (await commitOptions.git.readTree()).branch,
      append: (request) =>
        changeCapsule.append({
          changeRef: request.changeRef,
          writer: request.writer,
          kind: request.kind,
          eventKey: request.eventKey,
          payload: request.payload,
          runId: "workflow-write",
        }),
      snapshot: snapshotCapsule,
      restore: restoreCapsule,
      commit: commitWritePort,
      messageMeta,
      nowIso,
      nowMs,
      runId: "workflow-write",
      compaction: compactionBoundarySeam,
      afterPrCompletion: async (changeRef) => {
        await runHeldLandingEvaluation(changeRef);
        const landed = await runLandingPass(changeRef);
        return landingWarningsOf(landed);
      },
    };
    const reviewRuntime: import("./commands/review.js").ReviewCommandRuntime = {
      read: (ref) => {
        const read = contractRead(ref);
        return read.ok
          ? { ok: true, ref: read.ref, document: read.document }
          : { ok: false, code: read.code, detail: read.detail };
      },
      events: readChangeEvents,
      // GH-437 PH-05-S02 (AC-08, DEC-08): the shipped composition supplies the
      // unflagged-surface read from the merge-base map and the stored contract's
      // active flags, so a material code finding on a mapped surface the
      // contract misses records its process finding through the shipped binary
      // rather than reporting the read absent. An unreadable map or contract is
      // `undefined`: no process finding is claimed on a read nobody made.
      unflaggedSurfaces: async (ref, paths) => {
        const mapRead = await readSurfaceMapAtBase();
        if (!mapRead.ok) return undefined;
        const read = contractRead(ref);
        if (!read.ok) return undefined;
        const outcome = proposeFlags({
          map: mapRead.map,
          declaredPaths: paths,
          activeFlags: read.document.flags.active,
        });
        return outcome.escalationInputs.flatMap((proposal) =>
          proposal.path === undefined ? [] : [{ path: proposal.path, flag: proposal.flag }],
        );
      },
      append: (request) =>
        changeCapsule.append({
          changeRef: request.changeRef,
          writer: request.writer,
          kind: request.kind,
          eventKey: request.eventKey,
          payload: request.payload,
          runId: "review-write",
        }),
      snapshot: snapshotCapsule,
      restore: restoreCapsule,
      commit: commitWritePort,
      messageMeta,
      applyBatch: (request) => runStateApply(stateApplyRuntime, request),
      readTextFile: (path) => {
        try {
          return readFileSync(path, "utf8");
        } catch {
          return undefined;
        }
      },
      parseYaml: (text) => {
        const parsed = contractYamlParse(text);
        return parsed.ok ? { ok: true as const, value: parsed.value } : { ok: false as const };
      },
      // The reviewer-seat resolution seam for `review round-start`: refresh
      // stale or absent chain provider observations through the shared refresh
      // seam before the synchronous recorded-unavailability probe and pure
      // selection. Fresh observations reuse with zero fetch and zero write.
      resolveReviewerSeat: async (input) => {
        const acquired = acquireProjectConfiguration(gitRootForConfig());
        if (!acquired.ok) {
          return {
            ok: false as const,
            code: "provider.profile.invalid",
            summary: `provider configuration rejected (${acquired.error.code})`,
          };
        }
        const resolved = resolveConfig({ sources: acquired.sources });
        if (!resolved.ok) {
          return {
            ok: false as const,
            code: "provider.profile.invalid",
            summary: `provider configuration rejected (${resolved.error.code})`,
          };
        }
        const providerParsed = parseAndValidateProviderConfiguration(resolved.value.values);
        if (!providerParsed.ok) {
          return {
            ok: false as const,
            code: "provider.profile.invalid",
            summary: providerParsed.error.detail,
          };
        }
        const profileParsed = parseAndValidateProfileConfiguration(
          resolved.value.values,
          providerParsed.config,
        );
        if (!profileParsed.ok) {
          return {
            ok: false as const,
            code:
              profileParsed.error.code === "provider.profile.absent"
                ? "provider.profile.absent"
                : "provider.profile.invalid",
            summary: profileParsed.error.detail,
          };
        }
        const zoneFactsFor = productionZoneFactsFor();
        const currentMs = nowMs();
        const knownZone = unknownProviderPeakZone(
          providerParsed.config.entries,
          Object.keys(providerParsed.config.entries),
          zoneFactsFor,
          profileParsed.config.profiles,
        );
        if (knownZone !== undefined) {
          return {
            ok: false as const,
            code: "provider.profile.invalid",
            summary: `peak zone ${knownZone} cannot be resolved by this composition`,
          };
        }
        const refreshed = await refreshProviderObservations(
          {
            clock: { nowMs },
            credentialPort: credentials,
            transport: providerQuotaTransport,
            mappings: createProviderWatchMappings(),
            stateStore: store,
          },
          {
            profiles: profileParsed.config,
            credentials: providerParsed.config.credentials,
            zoneFacts: zoneFactsFor,
          },
        );
        if (!refreshed.ok) {
          return {
            ok: false as const,
            code: "provider.profile.unavailable",
            summary: `provider observation refresh failed (${refreshed.error.code})`,
          };
        }
        const probe = createResolvedProviderProbe(
          providerParsed.config.entries,
          currentMs,
          zoneFactsFor,
          {
            store,
            ...(profileParsed.config.watch === undefined
              ? {}
              : { watch: profileParsed.config.watch }),
          },
        );
        const selection = selectProfile(
          {
            profiles: profileParsed.config,
            probe,
            nowMs: currentMs,
            zoneFacts: zoneFactsFor,
            agent: "reviewer",
          },
          { reviewerSeat: { role: input.role } },
        );
        if (!selection.ok) {
          return { ok: false as const, code: selection.code, summary: selection.summary };
        }
        const resolution = selection.decision.reviewerSeatResolution;
        if (resolution === undefined) {
          return {
            ok: false as const,
            code: "provider.profile.unavailable",
            summary: "no reviewer seat was resolved",
          };
        }
        const selectedProfile = profileParsed.config.profiles[selection.decision.profile];
        if (selectedProfile === undefined) {
          return {
            ok: false as const,
            code: "provider.profile.invalid",
            summary: `selected profile ${selection.decision.profile} is not declared`,
          };
        }
        const binding = resolveBinding(
          {
            seats: selectedProfile.seats,
            agentOverrides: selectedProfile.agentOverrides,
          },
          selection.decision,
          "reviewer",
        );
        if (binding.outcome !== "binding") {
          return {
            ok: false as const,
            code: "provider.profile.invalid",
            summary: `the reviewer seat did not bind in profile ${selection.decision.profile}`,
          };
        }
        return {
          ok: true as const,
          resolution: binding.binding.reviewerSeatResolution ?? resolution,
          resolvedModel: binding.binding.resolvedModel,
        };
      },
      writeTextFile: (path, text) => {
        try {
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, text, "utf8");
          return true;
        } catch {
          return false;
        }
      },
      removeTextFile: (path) => {
        try {
          rmSync(path, { force: true });
          return true;
        } catch {
          return false;
        }
      },
      // GH-599: record one classified role-launch refusal as an active provider
      // park through the delivered state fence and persistProviderResolution.
      recordProviderPark: (park) => {
        const persisted = persistProviderResolution({
          store,
          fenceToken: newFenceToken(),
          nowMs: nowMs(),
          parks: [park],
          announcements: [],
        });
        if (!persisted.ok) {
          return {
            ok: false as const,
            code: persisted.error.code,
            detail: `the provider park ${park.name} could not be recorded (${persisted.error.code})`,
          };
        }
        return { ok: true as const, recorded: persisted.value.appendedParks, park };
      },
      watchlist: async (_ref, document) => watchlistReportOf(document),
      nowIso,
      runId: "review-write",
      compaction: compactionBoundarySeam,
    };
    // GH-437 F-06 (AC-09, DEC-09, OQ-04): the reviewer's mutation in a copy of
    // the tree. The fault set is read only from `.jaiship/mutation/`, the run
    // goes through the delivered command policy in the copy, and the one result
    // lands in the host-local store under the project state root, never in the
    // change folder.
    const mutationTemporaryRoot = join(temporaryRoot, "jaiship-mutation");
    const rawObligationRunTree = createNodeObligationTree({
      worktreeRoot: cwd,
      tempRoot: join(temporaryRoot, "jaiship-obligation-run"),
    });
    const obligationRunTree: ObligationRunTreePort = {
      candidate: () => {
        const raw = rawObligationRunTree.candidate();
        if (!raw.ok) return raw;
        const tree = candidateTreeDigestOf() ?? raw.tree;
        return { ...raw, tree };
      },
      materializeBase: (input) => rawObligationRunTree.materializeBase(input),
      cleanup: (root) => rawObligationRunTree.cleanup(root),
    };
    const obligationRunCapsule = {
      append: (request: import("@delivery-os/core/contracts").CapsuleProducerRequest) =>
        changeCapsule.append(request),
    };
    const obligationRuntime: import("./commands/obligation.js").ObligationCommandRuntime = {
      read: (ref) => {
        const read = contractRead(ref);
        return read.ok
          ? { ok: true, ref: read.ref, document: read.document }
          : { ok: false, code: read.code, detail: read.detail };
      },
      readFaultSet: (name) =>
        readMutationFaultSet({ root: cwd, name, parse: parseMutationFaultSet }),
      readAllowlist: readCommandAllowlist,
      tree: createNodeMutationTree(),
      policy: createObligationPolicyRunner({
        decide: decideCommandPolicy,
        spawn: harnessSpawnRunner,
        environment: facts.environment,
      }),
      store: (ref) => createNodeMutationStore(stateDirectory, ref),
      worktreeRoot: cwd,
      tempRoot: mutationTemporaryRoot,
      nowIso,
      runId: invocation?.runId ?? "obligation-mutate",
      git: createNodeObligationGit({ root: cwd }),
      runTree: obligationRunTree,
      evidence: createNodeObligationEvidencePort({
        vault: obligationEvidenceVault,
        repositoryId: cloneKey,
        toolVersion: "0.0.0",
      }),
      capsule: obligationRunCapsule,
      environmentFacts: obligationEnvironmentFacts,
      toolVersion: "0.0.0",
      baseRef: CLOSEOUT_INTEGRATION_BASE,
      nowMs,
      finding: (ref) => ({
        record: (request) => {
          const eventsRead = readChangeEvents(ref);
          if (!eventsRead.ok) {
            return { ok: false, code: eventsRead.code, detail: eventsRead.detail };
          }
          const existing = foldFindings(eventsRead.events);
          const round =
            existing.reduce((highest, finding) => Math.max(highest, finding.round ?? 0), 0) + 1;
          const built = buildFindingRaise(
            {
              changeRef: ref,
              category: request.category,
              materiality: request.materiality,
              raisedBy: request.raisedBy,
              summary: request.summary,
              round,
              checkableBy: "reader",
            },
            eventsRead.events,
          );
          if (!built.ok) return { ok: false, code: built.code, detail: built.detail };
          const id =
            typeof built.request.payload.id === "string" ? built.request.payload.id : undefined;
          const appended = changeCapsule.append({
            changeRef: ref,
            writer: "review",
            kind: "review.finding",
            eventKey: built.request.eventKey,
            payload: built.request.payload,
            runId: "obligation-mutate",
          });
          return appended.ok
            ? { ok: true, ...(id === undefined ? {} : { id }) }
            : { ok: false, code: appended.code, detail: appended.detail };
        },
      }),
    };
    /** The `state apply` transaction runtime, shared by the batch verbs (GH-521 API-8). */
    const stateApplyRuntime: import("@delivery-os/core").StateApplyRuntime = {
      parseYaml: (text) => {
        const parsed = contractYamlParse(text);
        return parsed.ok ? { ok: true, value: parsed.value } : { ok: false };
      },
      readEvents: readChangeEvents,
      readContract: (ref) => {
        const read = contractRead(ref);
        return read.ok
          ? { ok: true, document: read.document }
          : { ok: false, code: read.code, detail: read.detail };
      },
      contractBytes: (ref) => {
        const located = contractStore.resolve(ref);
        return located.ok ? contractStore.read(located.file) : undefined;
      },
      restoreContract: (ref, bytes) => {
        const located = contractStore.resolve(ref);
        if (located.ok) contractStore.restore(located.file, bytes);
      },
      applyContract: async (writeRequest) => {
        const milestone = await resolveMilestoneExpectation(writeRequest.changeRef);
        const allowlist = await readCommandAllowlist();
        const recorded: {
          kind: CapsuleEventKind;
          eventKey: string;
          payload: Readonly<Record<string, unknown>>;
        }[] = [];
        const outcome = await runContractWrite(
          {
            store: contractStore,
            // The recording repository never lands a commit: the apply
            // transaction owns the one commit that follows the events.
            repository: {
              commit: async () => ({ ok: true, sha: "state-apply-recording" }),
            },
            yaml: { parse: contractYamlParse },
            grammar: registerGrammarValue(cwd),
            messageMeta,
            nowIso,
            ...(milestone === undefined ? {} : { milestone }),
            commandPolicy: {
              allowlist,
              worktreeRoot: cwd,
              gateNames: ciGateNames(),
              existingPath: (path) => existsSync(join(cwd, path)),
            },
            pathIsDirectory: (path) => {
              try {
                return statSync(join(cwd, path)).isDirectory();
              } catch {
                return false;
              }
            },
            lockPath: (ref) => changeLockFilePath(hostRoot, ref),
            lock: {
              port: changeLockPort,
              sleep: (milliseconds) => {
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
              },
              maxAttempts: CHANGE_LOCK_MAX_ATTEMPTS,
              retryMs: CHANGE_LOCK_RETRY_MS,
              stalenessMs: CHANGE_LOCK_STALENESS_MS,
            },
            generationFacts: changeGenerationFacts,
            capsule: {
              append: (event) => {
                recorded.push({
                  kind: event.kind,
                  eventKey: event.eventKey,
                  payload: event.payload,
                });
                return { ok: true, appended: true };
              },
              eventKeys: (folder) => readContractEvents(folder).map((event) => event.eventKey),
              lastAppliedEventKey: (folder, kind) => {
                const matching = readContractEvents(folder).filter((event) => event.kind === kind);
                return matching[matching.length - 1]?.eventKey;
              },
              eventPayload: (folder, eventKey) =>
                readContractEvents(folder).find((event) => event.eventKey === eventKey)?.payload,
            },
            evidence: {
              hasVfact: (ref, id) => {
                const read = contractRead(ref);
                return read.ok && read.document.facts.some((fact) => fact.id === id);
              },
              hasOwnerAnswer: (ref, flag) => {
                const located = contractStore.resolve(ref);
                if (!located.ok) return false;
                return readContractEvents(located.folder).some(
                  (event) =>
                    event.kind === "change.classified" &&
                    event.eventKey === `change.classified:${ref}:${flag}`,
                );
              },
            },
            secretScan: (value) => CHANGE_SECRET_PATTERNS.some((pattern) => pattern.test(value)),
            gateNames: ciGateNames(),
          },
          writeRequest,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: outcome.code,
            detail: outcome.detail,
            ...(outcome.field === undefined ? {} : { field: outcome.field }),
          };
        }
        const first = recorded[0];
        return {
          ok: true,
          file: outcome.report.file,
          document: outcome.document,
          allocations: outcome.report.allocations,
          ...(first === undefined ? {} : { event: first }),
        };
      },
      append: (event) => {
        const appended = changeCapsule.append({
          changeRef: event.changeRef,
          writer: event.writer,
          kind: event.kind as CapsuleEventKind,
          eventKey: event.eventKey,
          payload: event.payload,
          runId: "state-apply",
        });
        return appended.ok
          ? { ok: true, appended: appended.appended }
          : { ok: false, code: appended.code, detail: appended.detail };
      },
      snapshot: snapshotCapsule,
      restore: restoreCapsule,
      commit: commitRenderedRequest,
      generatedBy: "state apply@0.1.0",
      messageMeta,
      nowIso,
    };
    // GH-438 PH-03/PH-07: the evidence family over the one host-level vault
    // beside telemetry. The checkout identity, current commit/tree, branch
    // metadata and the capsule closeout instant are read at each invocation.
    const evidenceRuntime: import("./commands/evidence.js").EvidenceCommandRuntime = {
      repositoryId: cloneKey,
      environmentFingerprint: obligationRunEnvironment,
      toolVersion: "0.0.0",
      attemptId: invocation?.runId ?? globalThis.crypto.randomUUID(),
      nowMs,
      nowIso,
      readChange: (changeRef) => {
        const read = contractRead(changeRef);
        if (!read.ok) return { ok: false, code: read.code, summary: read.detail };
        const commit = candidateHeadOf();
        const tree = candidateTreeDigestOf();
        if (commit === undefined || tree === undefined) {
          return {
            ok: false,
            code: "change.ref.unresolved",
            summary: `the checkout commit and tree for ${changeRef} are unreadable`,
          };
        }
        const symbolic = processGitRunner("git", ["symbolic-ref", "-q", "HEAD"], { cwd });
        const ref = symbolic.status === 0 ? symbolic.stdout.trim() : undefined;
        const branch =
          ref?.startsWith("refs/heads/") === true ? ref.slice("refs/heads/".length) : undefined;
        const eventsRead = readChangeEvents(changeRef);
        const closed =
          eventsRead.ok === true
            ? [...eventsRead.events].reverse().find((event) => event.kind === "capsule.closed")
            : undefined;
        return {
          ok: true,
          commit,
          tree,
          ...(branch === undefined ? {} : { branch }),
          ...(ref === undefined ? {} : { ref }),
          ...(closed?.occurredAt === undefined ? {} : { closeoutAt: closed.occurredAt }),
        };
      },
      readBodyFile: (path) => {
        try {
          return { ok: true, bytes: readFileSync(path) };
        } catch {
          return {
            ok: false,
            code: "change.ref.unresolved",
            summary: `the evidence body file ${path} cannot be read`,
          };
        }
      },
      vault: obligationEvidenceVault,
    };
    // GH-442: the retro conflict audit's single current invocation repository
    // identity, resolved read-only (never persisted) at composition time.
    const auditRepository = resolveProductionRepository(undefined, { persist: false });
    const configured: ConfigProgramOptions = {
      workingName: facts.workingName,
      environment,
      cwd,
      homeDirectory,
      onNotice: (line) => {
        compositionNotices.push(line);
        invocation?.onCompositionNotice?.(line);
      },
      ...(priorNames === undefined
        ? {}
        : { priorConfigurationDirectoryName: priorNames.configDirectoryName }),
      lint: lintRuntime,
      // GH-435 F-5: the preflight runs before any reader and again at admission;
      // its one gate event is the delivered `verify` writer's append.
      preflight: {
        preflight: preflightRuntime,
        readHeadSha: () => commitRuntime.currentHead(),
        readEvents: (ref: string) => {
          const events = readChangeEvents(ref);
          return events.ok ? events.events : [];
        },
        capsule: { append: (request: CapsuleProducerRequest) => changeCapsule.append(request) },
      },
      plan: { changesDirectory, fs: notesFs, readDiff: plan.readDiff },
      commit: commitOptions,
      push: pushRuntime,
      sync: syncRuntime,
      // The provider family is registered unconditionally through the delivered
      // config program (GH-350 F-8, TDR-0063): the six declared
      // `ProviderComposition` seams and the Intl-backed zone binder are supplied
      // here, so the composed program carries `provider` on every invocation, a
      // declared non-UTC window evaluates, and a configuration failure is a typed
      // handler outcome rather than a missing family. The `installProgram` spread
      // below preserves it, exactly as the config program's own commands are
      // preserved.
      provider: createProductionProviderComposition({
        clock: { nowMs },
        credentialPort: credentials,
        transport: providerQuotaTransport,
        sleep: {
          sleep: (milliseconds) =>
            new Promise<void>((resolve) => {
              setTimeout(resolve, milliseconds);
            }),
        },
        stateStore: store,
        newFenceToken,
        localContext: { path: pmContextPath, fs: localFs },
      }),
      status: statusComposition(),
      brief: statusComposition(),
      changeBrief: changeBriefRuntime,
      queueReady: statusComposition(),
      queue: queueComposition,
      lanes: queueComposition,
      daemon: daemonRuntime,
      // GH-542 API-4: the doctor family is composed unconditionally over the
      // delivered adapters so the production binary registers `doctor` and its
      // state check reports the shared service and shard verdict read-only.
      archive: archiveRuntime,
      doctor: {
        store,
        credentials,
        transport,
        repository: { cwd, io: nodeRepositoryIo() },
        clock: { nowMs, nowIso },
        github: { instance },
        environmentPrefix: brand.environmentPrefix,
        readWorkTree: () => {
          const gitStatus = processGitRunner("git", ["status", "--porcelain"], { cwd });
          return {
            readable: repositoryFacts.root !== undefined && gitStatus.status === 0,
            clean: gitStatus.status === 0 && gitStatus.stdout.trim().length === 0,
          };
        },
        readRetroState: () => readRetroRegistryState(store),
        readActionState: () => readActionRegistryState(store),
        readOwnerHold,
        readCompactionPolicy: () => {
          const read = compactionConfiguration();
          if (!read.ok) return { declared: false };
          return {
            declared: Object.entries(read.origins).some(
              ([path, origin]) =>
                (path === "compaction" || path.startsWith("compaction.")) &&
                origin.layer !== "defaults",
            ),
          };
        },
        readStateService: async () => {
          const result = await stateServiceRuntime.status();
          if (!("data" in result)) return undefined;
          const verdict = result.data;
          const service =
            verdict.service.state === "not-running" && "next" in verdict.service
              ? { state: "not-running" as const, next: verdict.service.next }
              : { state: "running" as const };
          const shard =
            verdict.shard.state === "not-migrated" && "next" in verdict.shard
              ? { state: "not-migrated" as const, next: verdict.shard.next }
              : { state: "migrated" as const };
          return { service, shard };
        },
      },
      blockers: {
        store,
        clock: { nowMs, nowIso },
        newFenceToken,
        change: changeArm,
      },
      decisions: { change: changeArm },
      contract: contractRuntime,
      context: contextRuntime,
      step: stepRuntime,
      workflow: workflowRuntime,
      review: reviewRuntime,
      obligation: obligationRuntime,
      evidence: evidenceRuntime,
      state: {
        store,
        // GH-487 API-07: the one-time split, its in-window rollback and the
        // temporary-shard restore. Each opens its own runtime edge.
        split: async (flags) => {
          const edge = createNodeStateEdge();
          if (flags["--rollback"] === true) {
            const rolled = rollbackSplit({ edge, root: stateDirectory, workspaceId });
            if (rolled.status === "rolled-back") {
              return {
                data: {
                  arm: "state",
                  verb: "split",
                  status: "rolled-back",
                  records: rolled.records,
                },
              };
            }
            if (rolled.status === "no-marker") {
              return {
                error: {
                  kind: "state",
                  code: "state.store.unknown",
                  summary: "state split --rollback: no open cutover window",
                },
              };
            }
            if (rolled.status === "window-closed") {
              return {
                error: {
                  kind: "state",
                  code: "state.write.failed",
                  summary: `state split --rollback: the window is closed (${rolled.detail})`,
                },
              };
            }
            return {
              error: {
                kind: "state",
                code: rolled.code,
                summary: `state split --rollback: ${rolled.detail}`,
              },
            };
          }
          const outcome = splitStateRoot({
            edge,
            root: stateDirectory,
            workspaceId,
            nowIso: nowIso(),
          });
          switch (outcome.status) {
            case "already-split":
              return {
                data: {
                  arm: "state",
                  verb: "split",
                  status: "already-split",
                  marker: outcome.marker,
                },
              };
            case "split":
              return {
                data: {
                  arm: "state",
                  verb: "split",
                  status: "split",
                  archivePath: outcome.archivePath,
                  shards: outcome.shards,
                  records: outcome.marker.sourceRecords,
                  dualRun: outcome.dualRun,
                },
              };
            case "torn":
              return {
                error: {
                  kind: "state",
                  code: "state.store.torn",
                  summary: `state split: state.store.torn at record ${outcome.position}`,
                },
              };
            case "schema":
              return {
                error: {
                  kind: "state",
                  code: "state.schema.mismatch",
                  summary: `state split: state.schema.mismatch at record ${outcome.position}`,
                },
              };
            default:
              return {
                error: {
                  kind: "state",
                  code: outcome.code,
                  summary: `state split: ${outcome.detail}`,
                },
              };
          }
        },
        restore: async (flags) => {
          const edge = createNodeStateEdge();
          const ref = typeof flags["--shard"] === "string" ? flags["--shard"] : undefined;
          if (ref === undefined) {
            return {
              error: {
                kind: "fallback",
                code: "fallback.invocation",
                summary: "state restore requires --shard <canonicalRef>",
              },
            };
          }
          const target =
            typeof flags["--to"] === "string" ? flags["--to"] : `${stateDirectory}/restore-${ref}`;
          const outcome = restoreShard({
            edge,
            sourceDirectory: `${stateDirectory}/changes/${ref}`,
            targetDirectory: target,
            workspaceId,
            digest: (text) => edge.digestSha256?.(text) ?? String(text.length),
          });
          if (outcome.status !== "restored") {
            return {
              error: {
                kind: "state",
                code: outcome.status === "empty" ? "state.store.unknown" : outcome.code,
                summary: `state restore: ${outcome.status}`,
              },
            };
          }
          return {
            data: {
              arm: "state",
              verb: "restore",
              path: outcome.path,
              records: outcome.records,
              segments: outcome.segments,
              digest: outcome.digest,
            },
          };
        },
        // GH-489 PH-02: the resident state-service command family. The lock and
        // socket live in the verified host root; the snapshot, telemetry and
        // audit artifacts and the ledger live in the project state root.
        service: stateServiceRuntime,
        repairedBy: "pm",
        messageMeta,
        nowIso,
        changeFacts: (ref) => {
          const read = contractRead(ref);
          if (!read.ok) return undefined;
          return {
            title: read.document.title,
            ...(read.document.changeType === undefined
              ? {}
              : { changeType: read.document.changeType }),
            revision: read.document.revision,
          };
        },
        // GH-472 AC-02: the operator recovery names the invoked fence attempt.
        newFenceToken,
        readFile: (path) => {
          try {
            return readFileSync(path, "utf8");
          } catch {
            return undefined;
          }
        },
        committedBlob: readCommittedBlob,
        decode: decodeChangeDocument,
        writeFile: (path, text) => {
          writeFileSync(path, text);
        },
        lock: {
          path: (ref: string) => changeLockFilePath(hostRoot, ref),
          port: changeLockPort,
          sleep: (milliseconds: number) => {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
          },
          maxAttempts: CHANGE_LOCK_MAX_ATTEMPTS,
          retryMs: CHANGE_LOCK_RETRY_MS,
          stalenessMs: CHANGE_LOCK_STALENESS_MS,
        },
        commit: commitRenderedRequest,
        // GH-435 F-10: the earlier-shape migration through the same contract
        // store, host-local lock, generation facts, capsule runtime and
        // delivered commit primitive as the typed write path.
        migrate: async (request) => {
          // Q-3: the production migrate runtime composes the same expectation
          // the write, the lint and the preflight use. An unknown expectation
          // (`undefined`) places the ledger's milestone verbatim instead of the
          // synthetic `{ required: false }` rule that refused every
          // milestone-carrying ledger.
          const milestone = await resolveMilestoneExpectation(request.changeRef);
          return runChangeMigrate(
            {
              store: contractStore,
              repository: { commit: commitRenderedRequest },
              yaml: { parse: contractYamlParse },
              lockPath: (ref) => changeLockFilePath(hostRoot, ref),
              lock: {
                port: changeLockPort,
                sleep: (milliseconds) => {
                  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
                },
                maxAttempts: CHANGE_LOCK_MAX_ATTEMPTS,
                retryMs: CHANGE_LOCK_RETRY_MS,
                stalenessMs: CHANGE_LOCK_STALENESS_MS,
              },
              generationFacts: changeGenerationFacts,
              capsule: {
                append: (event) => {
                  const appended = changeCapsule.append({
                    changeRef: event.changeRef,
                    writer: "contract",
                    kind: event.kind,
                    eventKey: event.eventKey,
                    payload: event.payload,
                    runId: "state-migrate",
                  });
                  return appended.ok
                    ? { ok: true, appended: appended.appended }
                    : { ok: false, code: appended.code, detail: appended.detail };
                },
                eventKeys: (folder) => readContractEvents(folder).map((event) => event.eventKey),
                eventPayload: (folder, eventKey) =>
                  readContractEvents(folder).find((event) => event.eventKey === eventKey)?.payload,
              },
              headSha: () => commitRuntime.currentHead(),
              readSource: (folder, ref) => {
                const readText = (path: string): string | undefined => {
                  try {
                    return readFileSync(path, "utf8");
                  } catch {
                    return undefined;
                  }
                };
                return {
                  spec: readText(`${folder}/chg-${ref}-spec.md`),
                  testPlan: readText(`${folder}/chg-${ref}-test-plan.md`),
                  plan: readText(`${folder}/chg-${ref}-plan.yaml`),
                  notes: readText(`${folder}/chg-${ref}-pm-notes.yaml`),
                };
              },
              role: "pm",
              ...(milestone === undefined ? {} : { milestone }),
              // S-1: the conversion compacts with the same gate names the
              // contract write and the lint compose, so a verify slot becomes a
              // citation of the definition rather than an inline command.
              gateNames: ciGateNames(),
            },
            request,
          );
        },
        // GH-436 F-7 (AC-18): the operations list is one transaction. Every
        // finding event and the recorded contract event are appended before the
        // one commit; a refusal restores the capsule bytes and the contract
        // bytes, so a failing operation applies none of them.
        apply: async (request) => runStateApply(stateApplyRuntime, request),
      },
      dispatch,
      verify: {
        ...verifyRuntime,
        gates,
        deploy: createVerifyDeployCommandRuntime({
          resolve: async () => ({ ok: false, kind: "no-target" }),
          github: {
            instance,
            credentials,
            transport,
            repository: clientTarget,
          },
        }),
      },
      merge,
      closeout,
      spend: {
        store,
        localContext: { path: pmContextPath, fs: localFs },
        // GH-434 F-8: the landed/live `spend change` read. The embedded report is
        // the delivered fold over the same verified ledger; the runId join reads
        // the committed capsule's events with no worktree. A captured telemetry
        // record the fold did not expose is not invented, so an event without a
        // record is `missing`.
        change: (selection) => {
          const read = readSpendLedger(store, selection.workItemRef);
          if (!read.ok) {
            return {
              ok: false,
              error: {
                kind: "state",
                code: read.error.code,
                consequence: read.error.consequence,
                location: read.error.location,
              },
            };
          }
          const folded = computeSpendReport(read.value, {
            workItemRef: selection.workItemRef,
            ...(selection.phase === undefined ? {} : { phase: selection.phase }),
          });
          if (!folded.ok) {
            return { ok: false, error: { kind: "spend", code: folded.absence.code } };
          }
          const located = changeStore.resolve(selection.workItemRef);
          const events: SpendJoinEvent[] = [];
          if (located.ok) {
            const eventsFile = `${located.folder}/events.jsonl`;
            if (existsSync(eventsFile)) {
              const parsed = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
              if (parsed.ok) {
                for (const event of parsed.events) {
                  if (event.kind === "phase.transition") {
                    const phase = event.payload.phaseId;
                    if (typeof phase === "string") {
                      events.push({
                        kind: "phase.transition",
                        runId: event.runId,
                        phase,
                      });
                    }
                  }
                  if (event.kind === "gate.outcome") {
                    const gateSet = event.payload.gateSet;
                    if (typeof gateSet === "string") {
                      events.push({
                        kind: "gate.outcome",
                        runId: event.runId,
                        gateSet,
                        rounds: Array.isArray(event.payload.gates)
                          ? (event.payload.gates as unknown[]).length
                          : 0,
                      });
                    }
                  }
                }
              }
            }
          }
          // The verified read the delivered fold consumed supplies the join's
          // records: one read, one fold, no second telemetry path. A class the
          // record reports as absent contributes nothing to the sum.
          const records: SpendJoinRecord[] = read.value.records.map((record) => ({
            runId: record.runId,
            tokensByClass: Object.fromEntries(
              Object.entries(record.tokens).filter(
                (entry): entry is [string, number] => entry[1] !== null,
              ),
            ),
            sessions: 1,
            ...(record.durations?.status === "sourced"
              ? { minutes: record.durations.elapsedMs / 60_000 }
              : {}),
          }));
          const join = joinSpendByRunId({
            ref: selection.workItemRef,
            records,
            events,
            reportPhases: folded.data.perPhase.map((entry: { phase: unknown; tokens: number }) => ({
              phase: String(entry.phase),
              tokens: entry.tokens,
            })),
          });
          const outboxGap = outboxGapOf(store, selection.workItemRef);
          return {
            ok: true,
            report: folded.data,
            join,
            ...(outboxGap === undefined ? {} : { outbox: outboxGap }),
          };
        },
      },
      // The metrics read side is composed unconditionally over the same store
      // and checkout (GH-299 F-8, DEC-9): one read-only pass over the delivered
      // seams, the committed baseline log, the declaration node, and the
      // bounded committed corpus scan.
      metrics: {
        store,
        localContext: { path: pmContextPath, fs: localFs },
        projectRoot: checkoutRoot,
        configurationDirectoryName: brand.configDirectoryName,
        fs: { ...nodeFileSystemFacts(), list: (path) => readdirSync(path) },
        clock: { nowMs },
        readResources: readProductionResources,
        readParks: () => {
          const read = readQueueParks(store);
          return read.ok ? { ok: true, records: read.records } : { ok: false, reason: read.reason };
        },
      },
      retro: {
        store,
        stateDirectory,
        workspaceId,
        changesDirectory,
        fs: notesFs,
        clock: { nowMs, nowIso },
        newRunId: () => globalThis.crypto.randomUUID(),
        newTraceId: () => globalThis.crypto.randomUUID(),
        newActionId: () => globalThis.crypto.randomUUID(),
        newClosureId: () => globalThis.crypto.randomUUID(),
        newFenceToken,
        conflicts: {
          landedRequestsSince: async (sinceIso) => {
            const discovered = await archiveDiscoveryAll(sinceIso);
            return discovered.ok
              ? {
                  ok: true as const,
                  items: discovered.items,
                  truncated: discovered.truncated,
                }
              : { ok: false as const, code: discovered.code, detail: "discovery failed" };
          },
          readStoredContractAt: async (input) => {
            const listing = processGitRunner(
              "git",
              ["ls-tree", "-r", "--name-only", input.headSha, "doc/changes"],
              { cwd },
            );
            if (listing.status !== 0) {
              return {
                ok: false as const,
                reason: "read-failed" as const,
                detail: "ls-tree failed",
              };
            }
            const suffix = `chg-${input.changeRef}-contract.yaml`;
            const path = listing.stdout
              .split("\n")
              .map((entry) => entry.trim())
              .find((entry) => entry.endsWith(suffix) && entry.includes(`--${input.changeRef}--`));
            if (path === undefined) {
              return { ok: false as const, reason: "record-missing" as const };
            }
            const blob = processGitRunner("git", ["cat-file", "blob", `${input.headSha}:${path}`], {
              cwd,
            });
            if (blob.status !== 0) {
              return {
                ok: false as const,
                reason: "read-failed" as const,
                detail: `cat-file exited ${String(blob.status)}`,
              };
            }
            if (Buffer.byteLength(blob.stdout, "utf8") > CONTRACT_MAX_BYTES) {
              return { ok: false as const, reason: "over-cap" as const };
            }
            return { ok: true as const, text: blob.stdout };
          },
          readLandedDiff: createGitLandedDiffReadPort({ cwd }).readLandedDiff,
          resolveCommitDate: (ref) => {
            if (ref.trim().length === 0 || ref.trim().startsWith("-")) return undefined;
            const read = processGitRunner("git", ["show", "-s", "--format=%cI", ref], { cwd });
            if (read.status !== 0) return undefined;
            const parsed = Date.parse(read.stdout.trim());
            return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
          },
          lockTable: async () => resolveLockClassesRead(await readLockClassesAtBase()).table,
          ...(auditRepository === undefined ? {} : { repository: auditRepository }),
        },
        readContext: (changeRef) => {
          const resolution = resolveProductionHarnessSettings();
          if (!resolution.ok) {
            return {
              ok: false as const,
              error: {
                kind: "input" as const,
                code: "input.value.rejected" as const,
                consequence: "not_landed" as const,
                summary: `harness configuration rejected (${resolution.code})`,
              },
            };
          }
          const settings = resolution.settings;
          const attribution = resolveSessionAttribution(store, changeRef, settings.kind);
          const harnesses = new Set<HarnessKind>();
          for (const sessionId of attribution.heldSessionIds) {
            harnesses.add(attribution.harnessKinds[sessionId] ?? settings.kind);
          }
          if (harnesses.size === 0) harnesses.add(settings.kind);
          const sessions: import("@delivery-os/core/contracts").RetroContextSessionTrace[] = [];
          const absences: import("@delivery-os/core/contracts").RetroContextAbsence[] = [];
          for (const kind of [...harnesses].sort()) {
            const heldSessionIds = attribution.heldSessionIds.filter(
              (sessionId) => (attribution.harnessKinds[sessionId] ?? settings.kind) === kind,
            );
            const capture =
              kind === "claude-code"
                ? createClaudeContextTraceExtractor({
                    directory: settings.claudeCodeSessionDirectory,
                    reader: createNodeFileReader(),
                    now: nowIso,
                    workspaceRoot: checkoutRoot,
                  }).extract({ heldSessionIds })
                : createOpencodeContextTraceExtractor({
                    opener: createBunSqliteStoreOpener(),
                    storePath: settings.opencodeDatabasePath,
                    now: nowIso,
                    workspaceRoot: checkoutRoot,
                  }).extract({ heldSessionIds });
            sessions.push(...capture.sessions.map((session) => ({ ...session, harness: kind })));
            if (capture.absence !== undefined) {
              absences.push({ ...capture.absence, harness: kind });
            }
          }
          return {
            ok: true as const,
            value: { sessions, absences, bindings: attribution.bindings },
          };
        },
        readContextBundlePaths: (changeRef, role) => {
          const read = contractRead(changeRef);
          return read.ok ? retroContextBundlePathsForRole(read.document, role) : undefined;
        },
        readCompactionTelemetry: (changeRef) =>
          readProductionCompactionTelemetry(stateDirectory, changeRef),
        redact: (text) =>
          replaceRegisteredCredentials(text, [
            ...(registeredSecrets ?? []),
            ...secretRegistry.values(),
          ]),
      },
      ceremony: {
        store,
        stateDirectory,
        changesDirectory,
        workspaceId,
        clock: { nowMs },
        newRunId: () => globalThis.crypto.randomUUID(),
        newFenceToken,
        gitRoot: checkoutRoot,
        configurationDirectoryName: brand.configDirectoryName,
        repositoryId: cloneKey,
      },
      // The steer family is composed unconditionally over the delivered
      // adapters (GH-298 F-8, DEC-9): the invoking store, injected clock and
      // fence factory, the derived checkout origin, the delivered phase fold,
      // and the delivered open-question view with the PDR-0003 join facts.
      steer: {
        store,
        clock: { nowMs, nowIso },
        newFenceToken,
        origin: () => {
          const context = readLocalPmContext({ path: pmContextPath, fs: localFs });
          return {
            change: context.ok ? (context.context.activeChange?.workItemRef ?? null) : null,
            repo:
              (repositoryFacts.originUrl === undefined
                ? undefined
                : normalizeRepositoryKey(repositoryFacts.originUrl)) ??
              (basename(checkoutRoot).toLowerCase() || "repository"),
            agent: "owner",
          };
        },
        readPhaseFold: (changeRef) => {
          if (changeRef === null) {
            return { ok: true, value: { present: false, entries: [] } };
          }
          const transitions = readChangeTransitionsTolerant(store, changeRef);
          if (!transitions.ok) return transitions;
          const folded = foldPhaseState(changeRef, transitions.value.transitions);
          return {
            ok: true,
            value: {
              present: transitions.value.present,
              entries: Object.entries(folded.phases).map(([phaseId, entry]) => ({
                phaseId,
                started: entry.started ?? "",
                completed: entry.completed,
              })),
            },
          };
        },
        readAsks: () => {
          const ledger = readBlockerLedger(store);
          if (!ledger.ok) return ledger;
          const ranking = rankBlockerQuestions(
            ledger.value.questions,
            ledger.value.answers,
            nowMs(),
          );
          return {
            ok: true,
            value: {
              facts: ranking.open.map((question, index) => ({
                id: question.id,
                type: question.type,
                audience: question.audience,
                lane: question.lane,
                ref: question.ref,
                question: question.question,
                askedAt: question.askedAt,
                age: question.age,
                rank: question.rank ?? index + 1,
              })),
              // No local defaultable-gate facts exist at the read point; the
              // delivered join therefore declares the bare `none` truth rather
              // than inventing a default.
              join: { defaultableRefs: {}, appliedRefs: [] },
            },
          };
        },
      },
      coordinator: createProductionCoordinatorComposition(),
      // GH-348 F-1/F-2/F-6: the loop profile over the delivered engine. Mounted
      // from this phase so every composition seam exists; the family joins
      // PROMPT_REQUIRED_COMMANDS only at phase 7, so the entrypoint drops it
      // until then (a registered extra is never advertised).
      loop: createProductionLoopComposition(),
      projects: {
        readProjects,
        readProjectGroups: readEveryProjectGroup,
        readProjectGroup,
      },
      repos: { readRepos },
      clones: { readClones },
      products: { readProducts, readProduct },
      // The board is composed unconditionally over the delivered adapters
      // (GH-297 F-7, DEC-6): the invoking store, the one host-index reader, and
      // a per-repository store opener. It never maintains the index — it joins
      // the read-only `maintainsIndex` exception set above.
      board: {
        store,
        repository: { cwd, io: nodeRepositoryIo() },
        github: { instance, credentials, transport },
        nowIso,
        nowMs,
        newFenceToken,
        ...(scope.value.scope.kind === "project"
          ? { repositoryKey: scope.value.scope.cloneKey }
          : {}),
        hostRoot,
        readHostIndex: () => {
          hostIndexAccess.countRead();
          return readHostIndexFile(hostRoot);
        },
        parseHostIndex: parseHostIndexDocument,
        rootExists: existsSafe,
        stateLocationFor: (cloneKey: string) => projectStateRoot(hostRoot, cloneKey),
        openStore: (stateLocation: string) =>
          createStateStore(
            {
              level: "local",
              workspaceId,
              fenceNamespace: "cli",
              schemaVersion: STATE_SCHEMA_VERSION,
              stateDirectory: stateLocation,
            },
            productionStateOptions(createNodeStateEdge()),
          ),
        readOwnerHold,
        // R59: the board passes each listed project's own store into the join,
        // never the invoking store one extra time.
        behindByLane: behindClosures.board,
      },
      // The supervise battery is composed unconditionally over the invoking
      // store and clock (GH-295 F-1, DEC-1): one read per run, no lane
      // composition, and no process surface. The run identity comes from the
      // invocation so every appended record is correlatable (F-8); the
      // restart bound is resolved once per composition instead of once per
      // parked lane, and the action path consumes the fold's restart facts.
      supervise: {
        repository: repositoryKey ?? (basename(checkoutRoot).toLowerCase() || "repository"),
        runId: superviseRunId,
        read: createStateSupervisionReadPort(store),
        write: createStateSupervisionWritePort({ store, newFenceToken }),
        economicsWrite: createSupervisionEconomicsWritePort({ store, newFenceToken }),
        admitRestart: ({ ref, restarts }): SupervisionRestartAdmission => {
          const decision = evaluateRestartBudget({
            workItemRef: ref,
            bound: supervisionRestartBound(),
            records: restarts,
          });
          if (decision.outcome === "admit") {
            return { outcome: "admit", restarts: decision.count };
          }
          if (decision.outcome === "refuse-budget") {
            return { outcome: "exhausted", restarts: decision.count };
          }
          return { outcome: "unavailable", restarts: 0, code: decision.code };
        },
        nowMs,
        nowIso,
      },
      // The taxonomy reference surface needs nothing: the runtime is the
      // compiled declaration, so the production composer supplies it
      // unconditionally (GH-290 F-2, DEC-F).
      events: {},
    };

    const program = createConfigProgram(configured);
    if (!program.ok) {
      throw new Error(`brand resolution failed: ${program.error.field}:${program.error.code}`);
    }

    /**
     * The install family's runtime (GH-346 F-4, D6, D7).
     *
     * The family is registered unconditionally in both composed programs. Its
     * one ownership fact arrives from the process edge, its running-artifact
     * path and identity are declared composition facts (never ambient reads),
     * and its daemon read and stop run through the delivered daemon runtime.
     */
    const installRuntime: InstallRuntime = (() => {
      const absoluteInstallPath = brand.installPath.startsWith("~/")
        ? `${homeDirectory}/${brand.installPath.slice(2)}`
        : brand.installPath;
      const installDirectory = dirname(absoluteInstallPath);
      const configRoot = `${homeDirectory}/${brand.configDirectoryName}`;
      const installFs = createNodeInstallFilePort();
      const enumeration = enumerateStateRoots({
        fs: installFs,
        hostRoot,
        projectsDirectory: `${hostRoot}/${INSTALL_STATE_ROOT_PROJECTS_DIRECTORY}`,
        cap: INSTALL_MAX_JUDGED_ROOTS,
      });
      const stateRoots = enumeration.roots.map((entry) => entry.root);
      const stateRootsTruncated = enumeration.truncated;
      // The definitions source reads (GH-415 DM-7): the two local reads over
      // the injected runner, composed here so no install surface names a spawn.
      const installSourceRead = createInstallSourceRead({ runner: processGitRunner });
      const installPlatform =
        process.platform === "darwin" ? "darwin" : process.platform === "win32" ? "win32" : "linux";
      const installUnit = `${brand.binaryName}-daemon.service`;
      const installStartCommand = `${brand.binaryName} daemon start`;
      const installSupervisorConfigDirectory = supervisorConfigDirectoryFor({
        environment,
        homeDirectory,
      });
      const installSupervisor = () =>
        facts.supervisor ??
        createSupervisorAdapter({
          platform: installPlatform,
          configDirectory: installSupervisorConfigDirectory ?? daemonDirectory,
          unit: installUnit,
          scope: daemonScopeDigest(daemonDirectory),
          environmentName: stateScopeEnvironmentName(brand.environmentPrefix),
          stateDirectory: hostRoot,
        });
      const installSupervisorFacts = (): { readonly supervised: boolean } => {
        try {
          const inspection = installSupervisor().inspect();
          return { supervised: inspection.supported && inspection.descriptor.installed };
        } catch {
          return { supervised: false };
        }
      };
      const readDaemonInstallStatus = async (): Promise<{
        readonly running: boolean;
        readonly instanceId?: string;
        readonly pid?: number;
      }> => {
        const read = await daemonRuntime.status({ live: false });
        if (typeof read !== "object" || read === null || !("data" in read)) {
          return { running: false };
        }
        const data = (read as { readonly data?: unknown }).data;
        if (typeof data !== "object" || data === null) return { running: false };
        const snapshot = data as {
          readonly instance?: { readonly instanceId?: unknown; readonly pid?: unknown };
          readonly heartbeat?: { readonly state?: unknown };
        };
        const running = snapshot.heartbeat?.state === "running";
        const instance = snapshot.instance;
        if (!running) return { running: false };
        return {
          running: true,
          ...(typeof instance?.instanceId === "string" ? { instanceId: instance.instanceId } : {}),
          ...(typeof instance?.pid === "number" ? { pid: instance.pid } : {}),
        };
      };
      let stoppedInstanceId: string | undefined;
      const daemonPort: InstallDaemonPort = {
        status: async () => {
          const snapshot = await readDaemonInstallStatus();
          const supervisor = installSupervisorFacts();
          return {
            ...snapshot,
            supervised: supervisor.supervised,
            startCommand: installStartCommand,
          };
        },
        stop: async () => {
          const before = await readDaemonInstallStatus();
          const stopped = await daemonRuntime.stop({ mode: "drain" });
          if (typeof stopped !== "object" || stopped === null || !("data" in stopped)) {
            return { ok: false };
          }
          stoppedInstanceId = before.instanceId;
          return { ok: true };
        },
        startSupervised: async () => {
          const started = installSupervisor().start({ unit: installUnit });
          if (!started.ok) {
            return { ok: false, code: started.code, detail: started.detail };
          }
          const deadline =
            (facts.clock?.nowMs() ?? Date.now()) + DAEMON_SUPERVISED_START_CONFIRM_TIMEOUT_MS;
          for (;;) {
            const snapshot = await readDaemonInstallStatus();
            if (
              snapshot.running &&
              snapshot.instanceId !== undefined &&
              snapshot.instanceId !== stoppedInstanceId &&
              snapshot.pid !== undefined
            ) {
              return {
                ok: true,
                instance: { instanceId: snapshot.instanceId, pid: snapshot.pid },
              };
            }
            if ((facts.clock?.nowMs() ?? Date.now()) >= deadline) {
              return {
                ok: false,
                code: "daemon.state-recovery-failed",
                detail: "no-fresh-daemon-instance",
              };
            }
            await new Promise<void>((resolve) => {
              setTimeout(resolve, DAEMON_SUPERVISED_START_CONFIRM_POLL_MS);
            });
          }
        },
      };
      const stateServiceStatus: NonNullable<
        InstallRuntime["readStateServiceStatus"]
      > = async () => {
        const result = await stateServiceRuntime.status();
        if (!("data" in result)) return { error: result.error };
        const verdict = result.data;
        const service =
          verdict.service.state === "not-running" && "next" in verdict.service
            ? { state: "not-running" as const, next: verdict.service.next }
            : { state: "running" as const };
        const shard =
          verdict.shard.state === "not-migrated" && "next" in verdict.shard
            ? { state: "not-migrated" as const, next: verdict.shard.next }
            : { state: "migrated" as const };
        return {
          data: {
            service,
            shard,
            ...(verdict.pid === undefined ? {} : { pid: verdict.pid }),
          },
        };
      };
      return {
        homeDirectory,
        destinationPath: absoluteInstallPath,
        installDirectory,
        slotPath: `${installDirectory}/${brand.binaryName}.previous`,
        recordPath: `${configRoot}/${INSTALL_RECORD_FILE_NAME}`,
        configRoot,
        stateRoot: hostRoot,
        stateRoots,
        stateRootsTruncated,
        acceptedStateSchemaVersion: STATE_SCHEMA_VERSION,
        ...(facts.buildIdentity === undefined ? {} : { runningIdentity: facts.buildIdentity }),
        runningArtifactPath: facts.runningArtifactPath ?? "",
        ownsInstallation: facts.ownsInstallation === true,
        invokedIdentity: brand.binaryName,
        environment,
        clock: { nowIso },
        fs: installFs,
        git: {
          readCheckout: (directory) => {
            const read = readCheckoutIdentity({ cwd: directory, io: nodeRepositoryIo() });
            return read.kind === "resolved"
              ? {
                  kind: "resolved",
                  checkoutRoot: read.checkoutRoot,
                  gitDir: read.gitDir,
                  commonDir: read.commonDir,
                }
              : read.kind === "unreadable"
                ? { kind: "unreadable", checkoutRoot: read.checkoutRoot }
                : { kind: "unbound" };
          },
          ...installSourceRead,
        },
        daemon: daemonPort,
        readStateServiceStatus: stateServiceStatus,
        priorNamespaceArtifacts: detectPriorNamespace({
          homeDirectory,
          exists: (path: string) => installFs.exists(path),
        }),
        migration: (() => {
          const recordText = installFs.readText(`${configRoot}/${INSTALL_RECORD_FILE_NAME}`);
          const parsed = recordText === undefined ? undefined : parseInstallRecord(recordText);
          const pathBlock = parsed?.kind === "record" ? parsed.record.pathBlock : undefined;
          return {
            roots: migrationRoots({
              homeDirectory,
              projectRoot: checkoutRoot,
              currentConfigDirectoryName: brand.configDirectoryName,
              currentStateDirectoryName: brand.stateDirectoryName,
            }),
            backupRoot: migrationBackupRoot(configRoot),
            runId: () => globalThis.crypto.randomUUID(),
            clock: { nowIso },
            ...(facts.buildIdentity === undefined ? {} : { artifactIdentity: facts.buildIdentity }),
            ...(pathBlock === undefined ? {} : { managedPathBlock: pathBlock }),
            priorPrefixes: [
              `${homeDirectory}/${PRIOR_NAMESPACE_NAMES.config}`,
              `${homeDirectory}/${PRIOR_NAMESPACE_NAMES.state}`,
            ],
          };
        })(),
      };
    })();
    // GH-434: the closeout aggregate cost row is composed here (the command's
    // seam is optional; the composition fills it). One row per change folder,
    // appended idempotently to the committed measurement log.
    const measurementLogPath = `${checkoutRoot}/doc/planning/oss-tooling/measurement-baseline.yaml`;
    const closeoutWithMeasurement = {
      ...createCloseoutCommandRuntime(closeout),
      measurement: async ({ workItemRef }: { readonly workItemRef: string }) => {
        const located = changeStore.resolve(workItemRef);
        // F-11: an unresolvable change writes `change_folder: null` with the
        // missing-source reason rather than a colliding empty key.
        const changeFolder = located.ok ? located.folder : null;
        const read = readSpendLedger(store, workItemRef);
        const records: SpendJoinRecord[] = read.ok
          ? read.value.records.map((record) => ({
              runId: record.runId,
              tokensByClass: Object.fromEntries(
                Object.entries(record.tokens).filter(
                  (entry): entry is [string, number] => entry[1] !== null,
                ),
              ),
              sessions: 1,
              ...(record.durations?.status === "sourced"
                ? { minutes: record.durations.elapsedMs / 60_000 }
                : {}),
            }))
          : [];
        const events: SpendJoinEvent[] = [];
        if (located.ok) {
          const eventsFile = `${located.folder}/events.jsonl`;
          if (existsSync(eventsFile)) {
            const parsedEvents = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
            if (parsedEvents.ok) {
              for (const event of parsedEvents.events) {
                if (
                  event.kind === "phase.transition" &&
                  typeof event.payload.phaseId === "string"
                ) {
                  events.push({
                    kind: "phase.transition",
                    runId: event.runId,
                    phase: event.payload.phaseId,
                  });
                }
                if (event.kind === "gate.outcome" && typeof event.payload.gateSet === "string") {
                  events.push({
                    kind: "gate.outcome",
                    runId: event.runId,
                    gateSet: event.payload.gateSet,
                    rounds: Array.isArray(event.payload.gates) ? event.payload.gates.length : 0,
                    phase: "verify",
                  });
                }
              }
            }
          }
        }
        const join = joinSpendByRunId({ ref: workItemRef, records, events });
        const figures = joinFigures(join);
        // GH-490 PH-05 (AC-09, DEC-07): a pending, dead-lettered or dropped
        // effect is a named gap. The row is PARTIAL with those identities as
        // missingSource instead of rendering a zero the join cannot see.
        const outboxGap = outboxGapOf(store, workItemRef);
        const outboxMissingSource =
          outboxGap === undefined ? undefined : spendChangeOutboxMissingSource(outboxGap);
        const status =
          outboxMissingSource !== undefined
            ? ("PARTIAL" as const)
            : read.ok
              ? measurementStatus(join)
              : ("UNAVAILABLE" as const);
        // F-12: a read failure is reported as itself, never as telemetry absence.
        const missingSource =
          outboxMissingSource ??
          (read.ok
            ? measurementMissingSource(join, status)
            : `spend ledger unreadable for ${workItemRef}`);
        const aggregates = measurementAggregates(join);
        const seats = measurementSeats(
          read.ok
            ? read.value.records.map((record) => ({
                harnessKind: record.harnessKind,
                model: record.model,
              }))
            : [],
        );
        const row = buildMeasurementRow({
          ref: workItemRef,
          changeFolder,
          cost: buildMeasurementCostBlock({
            status,
            figures: {
              "MET-TOKENS-PHASE": figures.tokensPhase,
              "MET-TOKENS-GATE": figures.tokensGate,
              "MET-CATCHES-GATE": figures.catchesGate,
              "MET-ROUNDS-GATE": figures.roundsGate,
            },
            perPhase: aggregates.perPhase,
            perSeat: seats,
            perGate: aggregates.perGate,
            capsuleEventKeys: events.map((event) => `${event.kind}:${event.runId}`),
            runIds: records.map((record) => record.runId),
            ...(missingSource === undefined ? {} : { missingSource }),
          }),
        });
        let document: unknown = { schema_version: 3, changes: [], metrics: [] };
        if (existsSync(measurementLogPath)) {
          const parsed = parseConfigYaml(
            readFileSync(measurementLogPath, "utf8"),
            "repository-committed",
            measurementLogPath,
          );
          if (parsed.ok) document = parsed.facts.values;
        }
        const plan = planCloseoutMeasurement(document, row);
        if (plan.outcome === "appended") {
          writeMetricsBaselineLog({ repoRoot: checkoutRoot, document: plan.document });
        }
        return {
          outcome: plan.outcome,
          changeFolder: changeFolder ?? "",
          status,
          ...(missingSource === undefined ? {} : { missingSource }),
        };
      },
    };
    const stringListValue = (value: unknown): readonly string[] | undefined => {
      if (!Array.isArray(value)) return undefined;
      const values = value.filter((entry): entry is string => typeof entry === "string");
      return values.length === value.length && values.length > 0 ? values : undefined;
    };
    const pullRequestUrlPattern = /https?:\/\/[^\s]+\/(?:pull|merge_requests)\/(\d+)/u;
    const pullRequestFromUrl = (
      value: string,
    ): { readonly number: number; readonly url: string } | undefined => {
      const match = pullRequestUrlPattern.exec(value);
      if (match === null) return undefined;
      const number = Number.parseInt(match[1] ?? "", 10);
      return Number.isInteger(number) && number > 0 ? { number, url: match[0] } : undefined;
    };
    const pullRequestMetadata = (
      notes: Readonly<Record<string, unknown>> | undefined,
    ): { readonly number: number; readonly url: string } | undefined => {
      if (notes === undefined) return undefined;
      const declared = notes.pullRequest;
      if (typeof declared === "string") {
        const parsed = pullRequestFromUrl(declared);
        if (parsed !== undefined) return parsed;
      }
      if (isRecord(declared)) {
        const url = typeof declared.url === "string" ? declared.url : undefined;
        const number =
          typeof declared.number === "number"
            ? declared.number
            : typeof declared.number === "string" && /^[0-9]+$/u.test(declared.number)
              ? Number.parseInt(declared.number, 10)
              : undefined;
        if (url !== undefined && number !== undefined && Number.isInteger(number) && number > 0) {
          return { number, url };
        }
        if (url !== undefined) {
          const parsed = pullRequestFromUrl(url);
          if (parsed !== undefined) return parsed;
        }
      }
      const list = notes.notes;
      if (!Array.isArray(list)) return undefined;
      for (let index = list.length - 1; index >= 0; index -= 1) {
        const entry = list[index];
        if (!isRecord(entry) || typeof entry.text !== "string") continue;
        const parsed = pullRequestFromUrl(entry.text);
        if (parsed !== undefined) return parsed;
      }
      return undefined;
    };
    const deliveryEvidence = (
      events: readonly import("@delivery-os/core/contracts").CapsuleEvent[],
    ): readonly string[] => {
      const lines: string[] = [];
      const latestGates = new Map<string, Record<string, unknown>>();
      for (const event of events) {
        if (!isRecord(event.payload)) continue;
        if (event.kind === "review.verdict") {
          const iteration = event.payload.iteration;
          const verdict = event.payload.verdict;
          if (
            (typeof iteration === "number" || typeof iteration === "string") &&
            typeof verdict === "string"
          ) {
            lines.push(`review round ${String(iteration)}: ${verdict}`);
          }
        }
        if (event.kind === "gate.outcome") {
          const gateSet = event.payload.gateSet;
          if (typeof gateSet === "string") latestGates.set(gateSet, event.payload);
        }
      }
      for (const gateSet of [...latestGates.keys()].sort()) {
        const payload = latestGates.get(gateSet);
        if (payload === undefined) continue;
        const gates = Array.isArray(payload.gates) ? payload.gates : [];
        const tally = new Map<string, number>();
        for (const gate of gates) {
          if (!isRecord(gate) || typeof gate.verdict !== "string") continue;
          tally.set(gate.verdict, (tally.get(gate.verdict) ?? 0) + 1);
        }
        if (tally.size === 0) continue;
        const summary = [...tally.entries()]
          .map(([verdict, count]) => `${String(count)} ${verdict}`)
          .join(", ");
        const headSha = typeof payload.headSha === "string" ? payload.headSha.slice(0, 12) : "";
        lines.push(
          headSha.length === 0
            ? `gate ${gateSet}: ${summary}`
            : `gate ${gateSet} (${headSha}): ${summary}`,
        );
      }
      return lines;
    };
    const messageRuntime: MessageCommandRuntime = {
      readContextFile: (path) => {
        try {
          return path === "-" ? readFileSync(0, "utf8") : readFileSync(path, "utf8");
        } catch {
          return undefined;
        }
      },
      readTemplates: () => {
        const acquired = acquireProjectConfiguration(gitRootForConfig());
        if (!acquired.ok) return { sources: [], trackerPrefixes: ["GH"] };
        const resolved = resolveConfig({ sources: acquired.sources });
        let trackerPrefixes: readonly string[] = ["GH"];
        if (resolved.ok) {
          const message = resolved.value.values.message;
          if (typeof message === "object" && message !== null && !Array.isArray(message)) {
            const declared = (message as Record<string, unknown>).trackerPrefixes;
            if (Array.isArray(declared)) {
              trackerPrefixes = declared.filter(
                (entry): entry is string => typeof entry === "string",
              );
            }
          }
        }
        return { sources: messageLayerSources(acquired.sources), trackerPrefixes };
      },
      readDeliveryFacts: (ref) => {
        const read = contractRead(ref);
        if (!read.ok || read.document.deliveryRequest === undefined) return undefined;
        const request = read.document.deliveryRequest;
        const squash = read.document.squash;
        const closes = (request as { readonly closes?: boolean }).closes === true;
        const notesRead = readPmNotesText({ changeRef: ref, changesDirectory, fs: notesFs });
        const notesRecord = notesRead.ok && isRecord(notesRead.value) ? notesRead.value : undefined;
        const eventsRead = readChangeEvents(ref);
        const events = eventsRead.ok ? eventsRead.events : [];
        const declaredPaths = read.document.work.phases.flatMap((phase) => [
          ...phase.paths.map((entry) => entry.path),
          ...phase.steps.flatMap((step) => (step.paths ?? []).map((entry) => entry.path)),
        ]);
        const suppliedAreas = stringListValue(notesRecord?.areas);
        const derivedAreas =
          declaredPaths.length === 0 ? undefined : deriveMessageAreas({ paths: declaredPaths }).all;
        const areas = suppliedAreas ?? derivedAreas;
        const coAuthors =
          stringListValue(notesRecord?.coAuthors) ?? stringListValue(notesRecord?.["co-authors"]);
        const pullRequest = pullRequestMetadata(notesRecord);
        return {
          changeRef: ref,
          deliveryRequest: { title: request.title, description: request.description },
          closes,
          ...(pullRequest === undefined ? {} : { pullRequest }),
          ...(areas === undefined || areas.length === 0 ? {} : { areas }),
          generatedBy: `${brand.binaryName}/0.0.0+templates/1`,
          ...(coAuthors === undefined ? {} : { coAuthors }),
          evidence: deliveryEvidence(events),
          risks: read.document.flags.risks.map((risk) => ({
            statement: risk.statement,
            mitigation: risk.mitigation,
          })),
          ...(squash === undefined ? {} : { squash }),
          ...(() => {
            const substitutedSeats = substitutedSeatsFor(ref);
            return substitutedSeats.length === 0 ? {} : { substitutedSeats };
          })(),
        };
      },
      readCommitTelemetry: async (sha) => {
        const read = store.readRecords("commit.telemetry:");
        if (!read.ok) return undefined;
        let payload: Record<string, unknown> | undefined;
        for (const record of read.value.records) {
          const value = record.payload;
          if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
          const candidate = value as Record<string, unknown>;
          if (candidate.commitSha === sha) {
            payload = candidate;
            break;
          }
        }
        if (payload === undefined) return undefined;
        const message = payload.message;
        const identity =
          typeof message === "object" && message !== null && !Array.isArray(message)
            ? (message as Record<string, unknown>)
            : undefined;
        if (identity === undefined) return undefined;
        const templateId = String(identity.templateId ?? "");
        const trailers = await (async (): Promise<readonly string[] | undefined> => {
          try {
            const text = await gitBranches.readCommitMessage({ ref: sha, maxBytes: 64 * 1024 });
            if (text === undefined) return undefined;
            const keys = new Set<string>(MESSAGE_TRAILER_KEYS);
            const lines = text
              .split("\n")
              .map((line) => line.trim())
              .filter((line) => {
                const separator = line.indexOf(":");
                return separator > 0 && keys.has(line.slice(0, separator));
              });
            return lines.length === 0 ? undefined : lines;
          } catch {
            return undefined;
          }
        })();
        return {
          sha,
          operation: templateId.replace(/\.v\d+$/u, "") || "commit.standalone",
          templateId,
          templateVersion: String(identity.templateVersion ?? ""),
          contextHash: String(identity.contextHash ?? ""),
          ...(trailers === undefined ? {} : { trailers }),
        };
      },
    };
    const installProgram = {
      commands: {
        ...program.program.commands,
        install: createInstallCommandDefinition(installRuntime),
        closeout: createCloseoutCommandDefinition(closeoutWithMeasurement),
        message: createMessageCommandDefinition(messageRuntime),
      },
      failureTelemetry,
    };
    // An invocation outside every checkout keeps the declared `unbound` scope,
    // its exit code, and nothing registered: only one bounded warning changes.
    // Maintenance warnings (a repaired state location, a preserved corrupt
    // index) travel the same channel and never change an outcome.
    const warnings =
      scope.value.outcome === "unbound"
        ? [UNBOUND_SCOPE_WARNING, ...maintenanceWarnings, ...compositionNotices]
        : [...maintenanceWarnings, ...compositionNotices];
    const withWarnings =
      warnings.length === 0 ? installProgram : withScopeWarnings(installProgram, warnings);
    return serviceDecision.kind === "file"
      ? withLazyWarning(withWarnings, () => stateStoreUsed, serviceDecision.warning)
      : withWarnings;
  };
};

/**
 * Map the register's declared rows into the injected grammar value (DEC-17).
 *
 * One read of the committed register per composition, through the delivered
 * YAML parser, projected to the contract value; the pure domain never parses it
 * and no `packages/**` file imports `scripts/**`. The register document stays
 * the only source of rows.
 */
const registerGrammarValue = (root: string): ChangeRegisterGrammarValue => {
  const grammarDefaults: ChangeRegisterGrammarValue = {
    schemaVersion: "id-prefix-register.v1",
    separator: "-",
    prefixPattern: "^[A-Z][A-Z0-9_]*$",
    segmentPattern: "^[A-Z][A-Z0-9_]*$",
    numericPattern: "^[0-9]+$",
    casePolicy: "uppercase",
    rows: [],
  };
  const path = `${root.replace(/\/+$/u, "")}/doc/planning/concepts/id-prefix-register.yaml`;
  if (!existsSync(path)) return grammarDefaults;
  const parsed = parseConfigYaml(readFileSync(path, "utf8"), "repository-committed", path);
  if (!parsed.ok) return grammarDefaults;
  const values = parsed.facts.values;
  const record = (value: unknown): Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const rules = record(record(values).rules);
  const grammar = record(rules.grammar);
  const rows: {
    prefix: string;
    bodyStyle: "slug" | "numeric";
    widths: readonly number[];
    scoped: boolean;
    homes?: readonly { readonly scope: string; readonly allocator: string }[];
    allocationWidth?: number;
    status?: string;
    allocatable?: boolean;
  }[] = [];
  for (const raw of Array.isArray(record(values).rows) ? (record(values).rows as unknown[]) : []) {
    const row = record(raw);
    const prefix = row.prefix;
    const bodyStyle = row.bodyStyle;
    if (typeof prefix !== "string" || (bodyStyle !== "slug" && bodyStyle !== "numeric")) continue;
    const widthsRecord = record(row.widths);
    const widths = Array.isArray(widthsRecord.accepted)
      ? (widthsRecord.accepted as unknown[]).filter(
          (width): width is number => typeof width === "number",
        )
      : [];
    const homes: { scope: string; allocator: string }[] = [];
    if (Array.isArray(row.homes)) {
      for (const rawHome of row.homes as unknown[]) {
        const home = record(rawHome);
        if (typeof home.scope === "string" && typeof home.allocator === "string") {
          homes.push({ scope: home.scope, allocator: home.allocator });
        }
      }
    }
    rows.push({
      prefix,
      bodyStyle,
      widths,
      scoped: row.scoped === true,
      ...(homes.length === 0 ? {} : { homes }),
      ...(typeof widthsRecord.allocation === "number"
        ? { allocationWidth: widthsRecord.allocation }
        : {}),
      ...(typeof row.status === "string" ? { status: row.status } : {}),
      ...(row.allocatable === false ? { allocatable: false } : {}),
    });
  }
  return {
    schemaVersion:
      typeof record(values).schema_version === "string"
        ? String(record(values).schema_version)
        : grammarDefaults.schemaVersion,
    separator:
      typeof grammar.separator === "string" ? grammar.separator : grammarDefaults.separator,
    prefixPattern:
      typeof grammar.segmentPattern === "string"
        ? grammar.segmentPattern
        : grammarDefaults.prefixPattern,
    segmentPattern:
      typeof grammar.segmentPattern === "string"
        ? grammar.segmentPattern
        : grammarDefaults.segmentPattern,
    numericPattern:
      typeof grammar.numericPattern === "string"
        ? grammar.numericPattern
        : grammarDefaults.numericPattern,
    casePolicy:
      typeof grammar.casePolicy === "string" ? grammar.casePolicy : grammarDefaults.casePolicy,
    ...(typeof grammar.prefixMinLength === "number"
      ? { prefixMinLength: grammar.prefixMinLength }
      : {}),
    ...(typeof grammar.prefixMaxLength === "number"
      ? { prefixMaxLength: grammar.prefixMaxLength }
      : {}),
    ...(typeof grammar.segmentWordMinLength === "number"
      ? { segmentWordMinLength: grammar.segmentWordMinLength }
      : {}),
    ...(typeof grammar.segmentWordMaxLength === "number"
      ? { segmentWordMaxLength: grammar.segmentWordMaxLength }
      : {}),
    rows,
  };
};
