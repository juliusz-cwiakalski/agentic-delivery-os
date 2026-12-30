/**
 * `@delivery-os/core` domain tier — pure rules.
 * No I/O, no runtime APIs; types only at scaffold.
 */

/** Placeholder marker for the pure domain tier. */
export type DomainPlaceholder = { readonly __tier: "domain" };

export type {
  CloseoutTelemetryRuntime,
  VerifyGatesAdmissionEvaluation,
  VerifyGatesAdmissionEvidenceFact,
  VerifyGatesAdmissionFacts,
  VerifyGatesAdmissionFinding,
  VerifyGatesAdmissionHeadFact,
  VerifyGatesAdmissionPathFinding,
  VerifyGatesAdmissionPathsFact,
  VerifyGatesAdmissionWarningFact,
} from "#contracts";
export {
  ARCHIVE_TAG_EXCLUDE_GLOB,
  ARCHIVE_TAG_PREFIX,
  type ArchiveLandingFacts,
  type ArchiveTagRenderInput,
  archiveOutcomeFromTagResult,
  archiveOutcomeKindOf,
  archiveTagContextOf,
  archiveTagDateOf,
  archiveTaggerAt,
  deriveArchiveTagName,
  isArchiveTag,
  nextArchiveTagName,
  renderArchiveTagMessage,
} from "./archive.js";
export {
  type BlockerDelegationDecision,
  type BlockerGuardRequest,
  type BlockerGuardVerdict,
  type BlockerPublishValidated,
  type BlockerPublishValidation,
  type BlockerRanking,
  type BlockerValidationCode,
  type BlockerValidationFailure,
  buildBlockerAnswerData,
  buildBlockerListData,
  buildBlockerPublishData,
  callerAudienceVariableName,
  evaluateBlockerGuard,
  formatBlockerQuestionId,
  isBlockerAudience,
  isBlockerQuestionType,
  isCoordinatorPickup,
  isCredentialNameShaped,
  projectBlockerLaneResume,
  rankBlockerQuestions,
  renderBlockerAnswerHuman,
  renderBlockerPublishHuman,
  renderBlockersHuman,
  resolveAnsweringAudience,
  resolveBlockerDelegation,
  validateBlockerAnswer,
  validateBlockerDelegationPolicy,
  validateBlockerPublish,
} from "./blockers.js";
export { projectBrief, renderBriefHuman } from "./brief.js";
export {
  BUNDLE_FETCH_RATE_TARGET,
  type BundleFetchRate,
  type BundleFetchRateRecord,
  type BundleFetchRateScope,
  type BundleReadReport,
  type BundleSectionLineCounts,
  type BundleSectionValues,
  bundleReadReport,
  bundleSectionLines,
  CONTEXT_BUNDLE_MEASURE_NAMES,
  type ContextBundleMeasureName,
  computeBundleFetchRate,
  computeBundleFetchRates,
  computeBundleMeasures,
  computeDuplicateLineShare,
  computeWordsPerCriterion,
  heaviestSections,
  SERVED_READ_AMPLIFICATION_TARGET,
  sectionLineCounts,
  servedReadAmplification,
  warningForBundle,
} from "./bundle-measures.js";
export {
  type CapsuleReviewIngestion,
  canonicalCapsuleJson,
  capsuleCapBreach,
  capsuleCaps,
  capsuleDigest,
  capsuleDisclosureOf,
  capsuleEventGaps,
  capsuleGateEventKey,
  capsulePhaseEventKey,
  capsulePromotionCounts,
  deriveCapsuleEventKey,
  emptyCapsulePayload,
  ingestReviewArtifacts,
  isCapsuleCandidateClass,
  isCapsuleCandidateStatus,
  isCapsuleEventKind,
  isCapsuleWriter,
  parseCapsuleEvents,
  payloadFieldViolations,
  serializeCapsuleEvent,
} from "./capsule.js";
export {
  type CandidateFileViolation,
  candidateFileViolations,
  evaluateCandidates,
  isDeclaredRejectionReason,
  normalizeCandidateStatement,
  validateCandidate,
} from "./capsule-candidates.js";
export {
  type CapsuleFoldInputState,
  type CapsuleFoldRead,
  capsuleFoldInputNames,
  foldInputOfKind,
  foldKindOf,
  readCapsuleFoldInputs,
} from "./capsule-fold.js";
export {
  addOnMet,
  CHANGE_BRIEF_FLAG_ADD_ONS,
  CHANGE_BRIEF_SCHEMA_ID,
  type ChangeBriefAddOn,
  type ChangeBriefDecision,
  type ChangeBriefDefinitionOfDone,
  type ChangeBriefFlag,
  type ChangeBriefHandover,
  type ChangeBriefHandoverInput,
  type ChangeBriefInput,
  type ChangeBriefOpenItem,
  type ChangeBriefPayload,
  changeBriefNextCommand,
  changeBriefProjection,
  type DefinitionOfDone,
  type DefinitionOfDoneBaseLeg,
  type DefinitionOfDoneFinding,
  type DefinitionOfDoneInput,
  type DefinitionOfDoneObligation,
  type DefinitionOfDoneObligationView,
  type DefinitionOfDoneWaiver,
  definitionOfDoneOf,
  isChangeBriefPayload,
  type OwnerAddOnEntry,
  type OwnerAddOnReport,
  ownerAddOnsOf,
  renderChangeBriefHuman,
} from "./change-brief.js";
export { computeChangeGeneration, generationMoved } from "./change-generation.js";
export {
  acquireChangeLock,
  type ChangeLockAcquisition,
  type ChangeLockInput,
  changeLockPath,
  releaseChangeLock,
} from "./change-lock.js";
export {
  CHANGE_MIGRATE_GENERATED_BY,
  type ChangeMigrateOutcome,
  type ChangeMigrateProjection,
  type ChangeMigrateProjectionInput,
  type ChangeMigrateReport,
  type ChangeMigrateRequest,
  type ChangeMigrateRuntime,
  type LegacySourceFiles,
  type MigrationMappingEntry,
  type MigrationUnplacedFact,
  mapLegacyChange,
  runChangeMigrate,
} from "./change-migrate.js";
export {
  addOpenItem,
  CHANGE_DATE_PATTERN,
  CHANGE_OPEN_ITEMS_REQUIRED_HEADER_KEYS,
  CHANGE_REF_PATTERN,
  CHANGE_SECRET_PATTERNS,
  CHANGE_TIMESTAMP_PATTERN,
  type ChangeIssue,
  type ChangeOpenItemsContext,
  type ChangeOpenItemsParseResult,
  type ChangeRegisterGrammarValue,
  type ChangeScannedString,
  canonicalOpenItemsBytes,
  deriveChangeIdempotencyKey,
  emptyOpenItemsDocument,
  hasOpenItems,
  highestRef,
  identifierViolations,
  isGenerationToken,
  nextRevision,
  openItemsByteLength,
  parseOpenItemsValue,
  type RankedOpenItem,
  rankedOpenItems,
  referenceViolations,
  removeOpenItem,
  scannedStrings,
  secretScanViolations,
  utf8Length,
  validateOpenItemsDocument,
  withReceipt,
} from "./change-open-items.js";
export {
  type ChangeRepairDecision,
  type ChangeRepairInput,
  type ChangeRepairOutcome,
  decideChangeRepair,
  isCanonicalBytes,
} from "./change-repair.js";
export {
  type ChangeCapsulePort,
  type ChangeGenerationFacts,
  type ChangeStateEvent,
  type ChangeTransactionOutcome,
  type ChangeTransactionRefusal,
  type ChangeTransactionRuntime,
  type ChangeTypedTransactionOutcome,
  type ChangeTypedWriteRequest,
  type ChangeWriteHooks,
  type ChangeWriteRequest,
  runChangeWrite,
  runTypedChangeWrite,
} from "./change-write-transaction.js";
export {
  boundCloseoutData,
  branchConvention,
  buildCloseoutPlan,
  type CloseoutBranchSafetyInput,
  type CloseoutBranchSafetyVerdict,
  type CloseoutBranchSelection,
  type CloseoutDependentFact,
  type CloseoutPlanFacts,
  type CloseoutPlanProvider,
  type CloseoutRunInput,
  type CloseoutRunResult,
  canonicalCloseoutJson,
  closeoutStepDefinitions,
  deriveCloseoutOperationId,
  evaluateBranchSafety,
  foldCloseoutOutcomes,
  isProtectedRef,
  planCloseoutMeasurement,
  renderCloseoutHuman,
  resolveCloseoutBaseRef,
  runCloseout,
  selectMatchingBranch,
  summarizeCloseout,
} from "./closeout.js";
export { evaluateDiffSweep } from "./closeout-diff-sweep.js";
export {
  CLOSEOUT_MEMBER_FOLD_PRECEDENCE,
  type CloseoutMemberFoldTier,
  type CloseoutMemberOperationOutcome,
  type CloseoutMemberOutcomeIndex,
  type CloseoutMemberReportMode,
  closeoutMemberRef,
  foldCloseoutMemberOutcomes,
  projectCloseoutMember,
  projectCloseoutMemberCleanup,
  projectCloseoutMemberIssueClosure,
  projectCloseoutMembers,
} from "./closeout-members.js";
export type { WorktreeSafetyInput } from "./closeout-worktree.js";
export { evaluateWorktreeSafety, planCloseoutWorktreeRemoval } from "./closeout-worktree.js";
export {
  boundCommandResult,
  type CitedCommand,
  COMMAND_POLICY_DENIAL_CODE,
  COMMAND_POLICY_EGRESS_PROGRAMS,
  COMMAND_POLICY_ENVIRONMENT_NAMES,
  COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_NAMES,
  COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_PREFIXES,
  COMMAND_POLICY_FORBIDDEN_ENVIRONMENT_SUFFIXES,
  COMMAND_POLICY_PAYLOAD_CAP_BYTES,
  COMMAND_POLICY_RAW_API_PROGRAMS,
  COMMAND_POLICY_RAW_API_SUBCOMMAND,
  COMMAND_POLICY_SHELL_COMMAND_FLAGS,
  COMMAND_POLICY_SHELL_PROGRAMS,
  COMMAND_POLICY_TRACKER_ENVIRONMENT_NAMES,
  COMMAND_REVIEWER_RESULT_MAX_CHARS,
  COMMAND_RUN_OUTCOMES,
  type CommandPolicyDecision,
  type CommandPolicyDenial,
  type CommandPolicyRefusalReason,
  type CommandPolicyRequest,
  type CommandReviewerBundle,
  type CommandReviewerRecord,
  type CommandRunOutcome,
  type ContractCommandPolicyFacts,
  citedCommands,
  commandPolicyDecisionId,
  commandPolicyEnvironmentViolation,
  commandReviewerBundle,
  decideCommandPolicy,
  denialRecordOf,
  refusedCitedCommand,
} from "./command-policy.js";
export {
  type CommitActFailure,
  type CommitActNoPending,
  type CommitActOutcome,
  type CommitActPorts,
  type CommitActRequest,
  type CommitActScope,
  type CommitActSuccess,
  type CommitActTimingObservation,
  type CommitExcluded,
  messageText,
  runCommitAct,
} from "./commit-act.js";
export {
  buildCommitBundle,
  type CommitBundleInput,
  type CommitBundleResult,
  isGeneratedNoise,
} from "./commit-bundle.js";
export { classifyCommitDelta } from "./commit-converge.js";
export {
  appendTrailerLines,
  type CommitMessageValidation,
  type CommitMessageValidationInput,
  commitTrackerPattern,
  hasIntactRepairTrailers,
  normalizeMessage,
  renderCommitMessage,
  repairTrailerLines,
  sanitizeCommitMessage,
  templateCommitMessage,
  templateSubject,
  validateCommitMessage,
} from "./commit-message.js";
export {
  type AcceptancePathGuardVerdict,
  type CommitSafetyVerdict,
  classifyAcceptancePathGuard,
  classifyCommitSafety,
  findingClasses,
} from "./commit-safety.js";
export {
  type CommitSkeletonInput,
  commitTypeForPhase,
  resolveCommitSkeleton,
} from "./commit-skeleton.js";
export {
  type CommitStagingInput,
  computeStagingPlan,
} from "./commit-staging.js";
export {
  type CommitGeneration,
  type CommitTransportPorts,
  type CommitTransportSelection,
  generateCommitMessage,
  selectCommitTransport,
} from "./commit-transport.js";
export {
  buildCompactionTelemetryRecord,
  type CompactionEvaluation,
  type CompactionEvaluationInput,
  type CompactionTelemetryRecordInput,
  evaluateCompactionPolicy,
  isCompactionPolicyActive,
  normalizeCompactionUsageObservation,
} from "./compaction.js";
export {
  buildContextBundle,
  type ContextBundleBuildInput,
  type ContextBundleTicket,
  type ContextSectionRead,
  contextBundleShapeOf,
  contextSectionValues,
  readContextSection,
  selectBundleSections,
} from "./context-bundle.js";
export {
  type CompactOptions,
  type CompactResult,
  checkPathEntry,
  checkStepPaths,
  checkTwoLineFields,
  compactContract,
  effectivePath,
  effectiveStepPaths,
  gateNameOf,
  resolvePathRecord,
} from "./contract-compact-form.js";
export {
  type ChangeFolderShape,
  type ChangeReadModel,
  changeFolderRecoveryGuidance,
  foldOpenLegacy,
  isLegacyChangeFolder,
  LEGACY_ARTIFACT_SUFFIXES,
  type LegacyArtifactRead,
  type LegacyChangeReadModel,
  type LegacyFolderInput,
  mapLegacyChangeToReadModel,
  mayRemoveCompatibilityReader,
  type OpenLegacyReport,
  removeCompatibilityReader,
  resolveChangeReadModel,
} from "./contract-compatibility.js";
export {
  type CompileContractScopeInput,
  type ContractConflictPhase,
  compileContractScope,
  evaluateContractConflict,
} from "./contract-conflicts.js";
export {
  type ContractParseOptions,
  type ContractYamlParse,
  type ContractYamlPort,
  checkContractBytes,
  effectiveExecutor,
  emitContractDocument,
  PHASE_TITLE_VERBS,
  parseContractDocument,
  parseContractValue,
  pathOf,
  phaseTitleViolation,
} from "./contract-document.js";
export {
  allocateIdentifiers,
  CONTRACT_STEP_SEGMENT,
  type ContractAllocationInput,
  type ContractAllocationResult,
  type ContractIdentifierAllocation,
  type ContractIdentifierMapping,
  type ContractIdentifierRequest,
  type ContractStepRequest,
  formatContractIdentifier,
  formatStepIdentifier,
  parseStepIdentifier,
} from "./contract-identifiers.js";
export {
  decideLightCard,
  type LightCardDecision,
  type LightCardTicket,
} from "./contract-light-card.js";
export {
  type ContractScopeInput,
  type ContractScopePath,
  type ContractScopePhase,
  type ContractScopeStep,
  type ContractScopeWork,
  canonicalPhaseIndicesForVariant,
  deriveContractPlan,
  effectiveVariantOf,
  emitProjectedPlan,
  planOriginOf,
  projectedPlanArtifactPath,
} from "./contract-scope.js";
export {
  CONTRACT_AUTHOR_SECTIONS,
  CONTRACT_SECTION_ROLES,
  CONTRACT_WRITE_VERBS,
  type ContractClassifyEvidence,
  type ContractWriteForm,
  type ContractWriteOutcome,
  type ContractWriteRefusal,
  type ContractWriteReport,
  type ContractWriteRequest,
  type ContractWriteRuntime,
  type ContractWriteVerb,
  collectContractIdentifiers,
  contractListPath,
  contractNextCommand,
  contractScanStrings,
  contractSectionPrefix,
  contractSectionsOf,
  type DiffAddition,
  type DiffAdditionAttribution,
  type DiffMovePlan,
  evaluatePathSyncFromDiff,
  mechanicalFinding,
  type PathSyncFromDiffEvaluation,
  type PathSyncFromDiffFacts,
  parseContractWriteForm,
  runContractWrite,
} from "./contract-write.js";
export {
  controlOfferedVersions,
  decodeControlLine,
  encodeControlFrame,
  unsupportedVersionError,
} from "./control-codec.js";
export {
  type ControlSessionApi,
  type ControlSessionOptions,
  type ControlSessionReceive,
  type ControlSubscriptionView,
  createControlSession,
} from "./control-session.js";
export {
  CREDENTIAL_TARGET_DEFAULTS,
  credentialDefaultsOrigin,
  credentialFileOrigin,
  credentialHostConfigPath,
  credentialOriginLabel,
  credentialProfileTargets,
  DEFAULT_CREDENTIAL_PROFILE_ROLE,
  duplicateBindingRefusal,
  HOST_CREDENTIAL_LAYER,
  HOST_CREDENTIALS_CONFIG_RELATIVE_PATH,
  selectCredentialProfile,
  validateCredentialBindings,
  validateCredentialCredentials,
  validateCredentialIntegrations,
  validateCredentialPlacement,
  validateCredentialProfile,
  validateDeclaredProductKeys,
} from "./credential-layers.js";
export {
  buildHeartbeat,
  type DaemonHeartbeatInput,
  type DaemonLiveness,
  foldDaemonLiveness,
} from "./daemon-heartbeat.js";
export {
  classifyLaneProgress,
  type LaneProgressInput,
  type LaneShapingInput,
  nextSpawnOrdinal,
  shapeDaemonLane,
} from "./daemon-lane.js";
export {
  type DaemonLockRefusal,
  daemonScopeDigest,
  evaluateDaemonLock,
  takeoverEvidence,
} from "./daemon-lock.js";
export {
  decidePeakResumes,
  decidePeakStops,
  type InterruptedRecoveryAdmission,
  type PeakEpisodeIdFactory,
  type PeakExhaustionPort,
  type PeakRecoveryAppendPort,
  type PeakReentryPort,
  type PeakResumeDecision,
  type PeakResumeRefusal,
  type PeakResumeRoute,
  type PeakRulesLookup,
  type PeakSessionResumePort,
  type PeakStopDecision,
  type PeakStopPort,
  type PeakWatchLane,
  type PeakZoneFactsFor,
  peakWindowOpenAt,
  recoverInterruptedLane,
  runPeakResume,
  runPeakWatch,
} from "./daemon-peak-pause.js";
export {
  decidePreemption,
  PREEMPTION_WRITABLE_STATES,
  type PreemptionDecision,
  type PreemptionInput,
} from "./daemon-preemption.js";
export {
  type DaemonLaneDecision,
  type DaemonLaneEvidence,
  decideDaemonLane,
} from "./daemon-reconcile.js";
export {
  type DaemonStatusFoldInput,
  foldDaemonStatus,
  renderDaemonStatusHuman,
} from "./daemon-status.js";
export {
  describeSupervisor,
  renderOwnershipMarker,
  renderSystemdUnit,
  type SupervisorDescriptorInput,
  type SupervisorOwnershipMarker,
  type SupervisorPlatform,
  type SystemdUnitInput,
  supervisorKindFor,
  supervisorSupported,
} from "./daemon-supervisor.js";
export {
  buildDispatchAuthorityView,
  type DispatchAuthorityFold,
  dualRunAuthority,
  foldDispatchHandover,
  isAuthoritative,
  parseDispatchAuthorityText,
  parseDispatchAuthorityView,
} from "./dispatch-authority.js";
export {
  buildComparisonRecord,
  buildCorroborationRecord,
  type ComparisonInput,
  type CorroborationFact,
  type CorroborationFacts,
  classifyFalseSuccess,
  comparisonClassOf,
  corroborationSatisfied,
  dispatchFamilyOf,
  isComparisonDivergence,
  isComparisonShapeValid,
  requiredCorroboration,
  unreadableCorroborationSources,
  windowCorroborationRequirement,
} from "./dispatch-comparison.js";
export {
  COUNTED_EVIDENCE_CLASS,
  countedEvidenceClass,
  type DispatchEvidenceWindow,
  type DispatchGateEvaluation,
  type DispatchRepositoryScope,
  evaluateHandoverGate,
  foldEvidenceWindow,
  handoverConditionsSnapshot,
  longestConsecutiveRun as dispatchLongestConsecutiveRun,
  toSummaryData,
} from "./dispatch-gate.js";
export {
  DISPATCH_IDENTITY_SCHEMA,
  DISPATCH_IDENTITY_SOURCES,
  type DispatchIdentityResolution,
  type DispatchIdentitySource,
  isRepositoryIdentity,
  isSpawnTitle,
  normalizeDispatchRepositoryKey,
  normalizeRepositoryRemote,
  parseIdentityMarker,
  resolveDispatchIdentity,
  serializeIdentityMarker,
  spawnTitleFor,
} from "./dispatch-identity.js";
export {
  DISPATCH_LIVENESS_ABSENCE_REASONS,
  DISPATCH_LIVENESS_SIGNALS,
  DISPATCH_LIVENESS_UNKNOWN_REASONS,
  DISPATCH_LIVENESS_VERDICTS,
  type DispatchLivenessAbsent,
  type DispatchLivenessEvaluation,
  type DispatchLivenessReading,
  type DispatchLivenessSignal,
  type DispatchLivenessSourced,
  type DispatchLivenessUnknownReason,
  type DispatchLivenessVerdict,
  evaluateDispatchLiveness,
} from "./dispatch-liveness.js";
export {
  boundDispatchLogLines,
  cutAtByteCap,
  type DispatchLogNameInput,
  type DispatchLogWrite,
  dispatchLogByteLength,
  dispatchLogFileName,
  dispatchLogTimestamp,
  planDispatchLogWrites,
  retainedDispatchLogNames,
  stitchDispatchLogLines,
} from "./dispatch-log.js";
export {
  composeDispatchMessage,
  DISPATCH_MESSAGE_LADDER,
  firstMessageReason,
  flattenMessageText,
} from "./dispatch-message.js";
export {
  boundDeliveringRefs,
  buildRefDeliveringData,
  buildRepositoryDeliveringData,
  buildStatusData,
  messageIsFinal,
  type OperatorLaneVerdict,
  operatorLaneFactsOf,
  operatorLaneFor,
  operatorLanesInRepository,
  operatorLaneVerdictOf,
  operatorMarkerOf,
  sessionActivityOf,
} from "./dispatch-operator-view.js";
export {
  buildLifecyclePrompt,
  buildPrepWavePrompt,
  DISPATCH_LIFECYCLE_SECTION_TITLES,
  DISPATCH_LIFECYCLE_SECTIONS,
  DISPATCH_PREP_SECTION_TITLES,
  DISPATCH_PREP_SECTIONS,
  type DispatchLifecyclePromptInput,
  type DispatchLifecycleSection,
  type DispatchPrepSection,
  lifecyclePromptSectionsPresent,
  prepPromptSectionsPresent,
} from "./dispatch-prompt.js";
export {
  classifyDispatchFailure,
  classifySpawnRefusal,
  DISPATCH_FAILURE_KINDS,
  DISPATCH_READ_FAILURE_SOURCES,
  type DispatchArtifactFacts,
  type DispatchDerivation,
  type DispatchFailureClassification,
  type DispatchFailureKind,
  type DispatchHarnessFacts,
  type DispatchLedgerFacts,
  type DispatchPrFact,
  type DispatchRead,
  type DispatchReadFailure,
  type DispatchRestartFacts,
  type DispatchResumeAdmission,
  type DispatchSpawnRefusal,
  type DispatchTrackerFacts,
  type DispatchTruthInput,
  deriveDispatchResult,
} from "./dispatch-result.js";
export {
  admissionRefusalPair,
  admitDispatchRestart,
  classifyGateStopOutcome,
  type DispatchRestartDecision,
  type DispatchResumeEconomics,
  type DispatchResumePlan,
  evaluateDispatchResumeEconomics,
  evaluateGateStop,
  type GateStopFact,
  type GateStopTruthFact,
  isGateStopEligible,
  planDispatchResume,
  selectGateStop,
} from "./dispatch-resume.js";
export {
  atOrAfter,
  decideLadder,
  decideRunEnd,
  decideRunStart,
  instantOf,
  isRunInFlight,
  type LadderDecision,
  type LadderInput,
  laterThan,
  type ObservedRunFacts,
  observeRunStart,
  RESUME_UNOBSERVABLE_READ,
  type ResumeStartBudget,
  type RunEndDecision,
  type RunObservationRead,
  type RunStartDecision,
  type RunStartInput,
  type RunStartOutcome,
  resumeStartBudget,
  runObservationOf,
} from "./dispatch-resume-observation.js";
export {
  DISPATCH_TRACKER_EXHAUSTED_IDENTITY,
  DISPATCH_TRACKER_LADDER_ATTEMPTS,
  DISPATCH_TRACKER_LADDER_BASE_MS,
  DISPATCH_TRACKER_LADDER_CAP_MS,
  type DispatchTrackerLadderOutcome,
  dispatchTrackerLadderWait,
  runDispatchTrackerLadder,
} from "./dispatch-tracker.js";
export {
  aggregateDoctorReport,
  formatDoctorFailureSummary,
  renderDoctorHuman,
  runIsolatedDoctorCheck,
} from "./doctor.js";
export {
  evaluateRestartBudget,
  foldRestartRecords,
  type RestartBudgetGateInput,
} from "./economics-budget.js";
export {
  economicsReferenceFor,
  formatBudgetEvidence,
  formatCapabilityGapEvidence,
  formatIncompleteEvidence,
  formatRefusalCorpus,
  formatStallEvidence,
  formatUneconomicalEvidence,
  formatUnevaluableEvidence,
  parseRefusalCorpus,
  type RefusalCorpus,
} from "./economics-evidence.js";
export {
  createOneShotResumeComposition,
  createSupervisedResumeComposition,
  evaluateResumeEconomics,
  isEconomicalRepay,
  type ResumeEconomicsDeps,
} from "./economics-resume.js";
export {
  deriveEconomicsView,
  latestUniqueProgressTokens,
} from "./economics-view.js";
export {
  type CommitQueryOutcome,
  commitIdempotencyKey,
  EFFECT_LEGAL_TRANSITIONS,
  type EffectTransitionDecision,
  mayReapply,
  normalizeStagedPaths,
  pathSetsEqual,
  resolveCommitEffect,
  resolveTrackerEffect,
  type TrackerQueryOutcome,
  transitionEffect,
} from "./effect-protocol.js";
// The stateless flag proposal (GH-437 PH-02; AC-02, AC-15): the surface map,
// the declared paths and the injected history and coverage facts in, each
// proposed flag and its source out, and the lcov coverage parser.
export {
  type CoverageFileFact,
  type DeliveredChangeFact,
  FLAG_PROPOSAL_SOURCES,
  type FlagProposal,
  type FlagProposalInput,
  type FlagProposalOutcome,
  type FlagProposalSource,
  matchesSurfacePattern,
  parseLcovCoverage,
  proposeFlags,
} from "./flag-proposal.js";
export {
  formatGateBatteryWaitLine,
  GATE_BATTERY_LIMIT_KEY,
  type GateBatteryLimitValidation,
  gateBatteryWaitSeconds,
  validateGateBatteryLimit,
} from "./gate-battery.js";
export {
  capsuleGateIdentityEventKey,
  decideGateReuse,
  GATE_REUSE_RUN_REASONS,
  type GateIdentity,
  type GateReuseDecision,
  type GateReuseInput,
  type GateReuseRunReason,
  isGreenGateOutcome,
  type RecordedGateOutcome,
  recordedGateOutcomeOf,
  recordedGateTier,
  recordedPathOnlyLintOutcome,
  sameGateIdentity,
} from "./gate-reuse.js";
export {
  declaredTierSteps,
  evidencePathViolations,
  type GateEvidencePathContext,
  type GatePlanRead,
  gateTierPlan,
  isGateStepIdentifier,
  resolveVerifyEvidencePaths,
  resolveVerifyTiers,
  type VerifyEvidencePathsRead,
  type VerifyTiersConfigRead,
} from "./gate-tier.js";
export { canonicalHarnessJson } from "./harness-canonical.js";
export {
  type HarnessCapabilityInspection,
  harnessCapabilityViolations,
  inspectHarnessCapability,
} from "./harness-capability.js";
export { classifyHarnessEvidence } from "./harness-classify.js";
export {
  assembleHarnessLiveness,
  createHarnessLivenessSignalSource,
  createSourcedWatchdogSignalSource,
  harnessLivenessToWatchdogSignals,
} from "./harness-liveness.js";
export {
  evaluateHarnessModeAvailability,
  type HarnessModeAvailability,
  type HarnessModeResolution,
  resolveHarnessMode,
} from "./harness-mode.js";
export {
  bindingEnvironmentRecords,
  bindingInvocationArgs,
  evaluateModelExpressibility,
  type HarnessAgentIdentityViolation,
  type HarnessBindingResolution,
  type HarnessModelExpressibility,
  type HarnessProfileView,
  type HarnessSelectionView,
  harnessAgentIdentityViolation,
  resolveBinding,
} from "./harness-profile-propagation.js";
export {
  type HarnessAdapterRegistration,
  type HarnessVersionProbe,
  harnessRegistryViolations,
  resolveHarnessInstance,
} from "./harness-registry.js";
export {
  buildHarnessSpawnEnvironment,
  providerCredentialEnvironmentEntries,
} from "./harness-spawn-env.js";
export {
  boundHarnessTelemetryCapture,
  renderHarnessTelemetryHuman,
} from "./harness-telemetry.js";
export {
  evaluateHarnessVersion,
  type HarnessVersionEvaluation,
  type HarnessVersionRequirement,
  harnessVersionInWindow,
  indeterminateHarnessVersion,
  normalizeHarnessVersion,
} from "./harness-version-window.js";
export {
  type ContractImpactAnswer,
  evaluateImpactPins,
  type ImpactAnswer,
  type ImpactDeclaredPath,
  type ImpactFacts,
  type ImpactPinsInput,
  type ImpactReference,
  type ImpactScanDiagnostics,
  type ImpactUndeclaredPin,
  impactBoundsDetail,
  impactInputOf,
  impactPinDetail,
  sourceIdentifiersOf,
} from "./impact-scan.js";
export {
  createLaneLaunchPlanner,
  type LaneLaunchPlanFacts,
  planLaneLaunch,
} from "./lane-launch-plan.js";
export {
  checkoutBasenameOf,
  defaultLaneWorktreeRoot,
  deriveLaneWorktreeEnvironment,
  GATE_TEMPORARY_DIRECTORY_EVIDENCE_LITERAL,
  LANE_PROVISIONING_STDERR_TAIL_CHARS,
  LANE_PROVISIONING_STEPS,
  LANE_WORKTREE_INSTALL_COMMAND,
  type LaneProvisioningStep,
  type LaneWorktreeEnvironment,
  laneWorktreePath,
  parentDirectory,
  resolveLaneWorktreeRoot,
} from "./lane-worktree-plan.js";
export {
  joinProofs,
  LINT_CHANGE_FAILURE_CODES,
  LINT_CHANGE_GATE_SET,
  LINT_CHANGE_SURFACE_MAP_CODES,
  LINT_CHANGE_WARNING_KINDS,
  type LintChangeCode,
  type LintChangeEscalation,
  type LintChangeFileRead,
  type LintChangeFinding,
  type LintChangeMeasures,
  type LintChangeOutcome,
  type LintChangeReport,
  type LintChangeRuntime,
  type LintChangeScopeEntry,
  type LintChangeStepReport,
  type LintChangeWarning,
  type LintChangeWarningKind,
  lintChange,
  phaseSubjectWarnings,
} from "./lint-change.js";
export {
  effectiveLockClass,
  effectiveLockClassOfDeclaration,
  LOCK_CLASSES_DECLARATION_PATH,
  type LockClassesRead,
  type LockClassesResolution,
  type LockClassesRevision,
  lockClassInRead,
  resolveLockClassesRead,
} from "./lock-classes.js";
export {
  type MeasurementMigrationResult,
  migrateMeasurementDocument,
} from "./measurement-migration.js";
export {
  appendMeasurementRow,
  buildMeasurementCostBlock,
  buildMeasurementRow,
  deriveChangeFolder,
  type MeasurementAppendResult,
  type MeasurementCostFacts,
  measurementAggregates,
  measurementFigureIds,
  measurementMissingSource,
  measurementRowKey,
  measurementSeats,
  measurementStatus,
} from "./measurement-row.js";
export { evaluateMemory } from "./memory-lint.js";
export {
  decideLandingMetadata,
  type MergeContractMetadata,
  type MergeContractMetadataRead,
  type MergeLandingMetadataDecision,
  type MergeLandingMetadataInput,
} from "./merge-contract-metadata.js";
export {
  evaluateMergeFreshness,
  isStaleAge,
  type MergeFreshnessEvaluation,
  type MergeFreshnessVoidingReason,
  type MergeGateSetDelta,
  type MergeVerificationStateReason,
  mergeDefaultFreshnessSeconds,
  mergeFreshnessBoundMs,
  mergeGateSetDelta,
  mergeVerificationAgeMs,
} from "./merge-freshness.js";
export {
  batteryGateEntries,
  declaredGateSetOf,
  enforcedMergeGateEntries,
  type MergeEffectiveGateSet,
  type MergeGateSetFailure,
  mergeGateSetIdentity,
  mergeSurfaceEntries,
  resolveMergeGateSet,
  resolveMergeGateSetFromConfig,
} from "./merge-gate-set.js";
export {
  type CiFailureClassification,
  type CiFailureEvidenceBundle,
  classifyCiFailure,
  deriveSystemicBaseFailureEntry,
  evaluateSystemicBaseFailureAdmission,
  heldLandingAgeMs,
  heldLandingBudgetMs,
  heldLandingWakeQuestionId,
  isCiFailureEvidenceIncomplete,
  isHeldBudgetDue,
  isHeldEvidenceFresh,
  MERGE_EVIDENCE_READ_ORDER,
  type MergeEvidenceRequestPlan,
  matchingSystemicBaseFailures,
  mergeEvidenceRequestPlan,
  mergeSystemicBaseFailureEntries,
  normalizeSystemicFailureChecks,
  resolveHeldLandingBudgetSeconds,
  type SystemicBaseFailureAdmissionInput,
  type SystemicBaseFailureKeyInput,
  systemicBaseFailureKey,
} from "./merge-held-landing.js";
export {
  evaluateLandingClass,
  type LandingCiFact,
  type LandingClassification,
  type LandingEvaluationInput,
  type LandingFindingFact,
  type LandingFindingsFact,
  type LandingOwnerGateFacts,
  type LandingOwnerGateWaiverFact,
  type LandingVerdictFact,
} from "./merge-landing-decision.js";
export {
  classifyTrackerTransition,
  evaluateRequiredJobGate,
  failedJobNames,
  type MergePosture,
  type MergeTrackerTransition,
  newRedJobs,
  ownerAttentionLabels,
  postureOf,
  type RequiredJobEvaluation,
  recordedFailedJobs,
} from "./merge-probe.js";
export {
  assertMergeDeliveryMetadataReason,
  assertMergeLandingMetadataReason,
  defaultFreshnessSeconds,
  gateSetFromValues,
  type MergeCheckRunPage,
  type MergeCredentialFacts,
  type MergeFailure,
  type MergeFailureEvidence,
  type MergeLandResult,
  type MergeRead,
  type MergeRecordAtHeadRead,
  type MergeRefreshResult,
  type MergeRequestDetailRead,
  type MergeTransactionConfig,
  type MergeTransactionOutcome,
  type MergeTransactionPorts,
  type MergeWorkItemRead,
  mergeBaseRef,
  mergePostLandingStepIds,
  policyRowForClass,
  renderMergeFailure,
  runMergeTransaction,
} from "./merge-transaction.js";
export {
  authorizeMergeWaiver,
  type MergeWaiverRefusalReason,
  type MergeWaiverVerdict,
  newestWaiverByGate,
  recordedWaiverAuthorizer,
} from "./merge-waiver.js";
export {
  BASELINE_ENTRY_DECLARATIONS,
  boundMetricsReport,
  computeMetricsReport,
  drawMetricsWindow,
  METRICS_ENTRY_ORDER,
  METRICS_VERDICTS,
  type MetricsFoldInput,
  type MetricsWindowOutcome,
  mapMeasurementKind,
  resolveMetricsBurnRate,
  resolveMetricsWindow,
} from "./metrics.js";
export { renderMetricsHuman } from "./metrics-text.js";
export {
  boardNeedsDecisionHistory,
  collectorUnavailableCode,
  evaluateOwnerGateSla,
  isCollectorUnavailableFamilyCode,
  type OwnerGateSlaPolicyViolation,
  projectBoard,
  renderBoardHuman,
  toBoardData,
  validateOwnerGateSlaPolicy,
} from "./owner-gate-sla.js";
export type { OwnerHoldMarkerOutcome, OwnerHoldResolutionInput } from "./owner-hold.js";
// The pure owner-hold resolver (GH-280 F-1, DM-1, D12): one injected fact over
// an injected environment record, production store directory, and marker
// outcome; no ambient environment or filesystem access.
export {
  ownerHoldEnvironmentVariableName,
  resolveOwnerHoldFact,
  sanitizeOwnerHoldReason,
} from "./owner-hold.js";
export { computePlanDiff, type PlanDiffInput } from "./plan-diff.js";
export {
  canonicalChangeRef,
  isMemberRef,
  MEMBER_REF_SEPARATOR,
  memberRefFor,
  type ParsedMemberRef,
  parseMemberRef,
  parsePlanMembers,
} from "./plan-members.js";
export {
  computeDeliveryOrder,
  computePlanOverlap,
  contractConflictFlagsOf,
  type DeliveryOrderEntryInput,
  type DeliveryOrderInput,
  type DeliveryOrderPatterns,
  declaredPathsOfScope,
  type PlanOverlapInput,
} from "./plan-overlap.js";
export {
  globToRegExp,
  normalizeRepoPath,
  packageCovers,
  scopeCoversPath,
  staticPrefix,
} from "./plan-paths.js";
export {
  type PlanValidateInput,
  planDocumentFromValidateData,
  validatePlan,
  validatePlanValue,
} from "./plan-validate.js";
export {
  comparedPhaseCount,
  firstPhaseDivergence,
  lintPmNotes,
  type PhaseDivergence,
  type PmNotesLintFinding,
  type PmNotesLintLocation,
  type PmNotesLintVerdict,
} from "./pm-notes-lint.js";
export {
  initialPollState,
  nextPollDelayMs,
  oneShotPollPlan,
  type PollPolicyState,
  pollDue,
  pollFailure,
  pollIssued,
  pollSuccess,
} from "./poll-policy.js";
export {
  citationParts,
  type DerivedChangedLiterals,
  deriveChangedLiterals,
  deriveChangedLiteralsReport,
  MAX_CHANGED_LITERALS,
  MAX_PATH_LITERALS,
  MAX_PREFLIGHT_LITERAL_OCCURRENCES,
  PREFLIGHT_CHECK_IDS,
  PREFLIGHT_CHECK_STATUSES,
  PREFLIGHT_GATE_SET,
  PREFLIGHT_LITERAL_SURFACES,
  PREFLIGHT_MISS_CATEGORIES,
  PREFLIGHT_MISS_CODES,
  PREFLIGHT_TYPED_BLOCK_STATES,
  type PreflightCheckId,
  type PreflightCheckReport,
  type PreflightCheckStatus,
  type PreflightCommandRun,
  type PreflightFileRead,
  type PreflightLiteralOccurrence,
  type PreflightLiteralSearch,
  type PreflightLiteralSurface,
  type PreflightMiss,
  type PreflightMissCategory,
  type PreflightOutcome,
  type PreflightReport,
  type PreflightRuntime,
  type PreflightTypedBlockCheck,
  type PreflightTypedBlockFacts,
  type PreflightTypedBlockState,
  type RecordedAdmissionDecision,
  recordedAdmissionDecision,
  runPreflight,
  typedBlockFactsOf,
} from "./preflight.js";
export {
  mergeBaseProductTreeIdentity,
  productTreeDirtyPaths,
  productTreeExcludedPrefixes,
  productTreeIdentity,
  toolchainIdentity,
} from "./product-tree.js";
export {
  createDeployGateState,
  deployEvidenceOf,
  evaluateDependencyGate,
  evaluateDeployGate,
  producerLanding,
  QUEUE_DEPLOY_READ_BUDGET,
  type QueueDependencyGateOutcome,
  type QueueDeployGateState,
  type QueueDeployOutcome,
} from "./queue-deploy-gate.js";
export {
  buildAdjacency,
  canonicalQueueRef,
  defaultQueuePriority,
  detectCycleForEdge,
  foldLatestDependencies,
  foldLatestDependencyRecords,
  foldLatestEntries,
  foldQueueGraph,
  mergeEdges,
  normalizeEdges,
  normalizeRepositoryKey,
  projectEntry,
  type QueueGraphEdge,
  type QueueGraphFold,
  type QueuePresenceFacts,
  queueGraphDocument,
  queuePresenceFacts,
  queueRefPresent,
} from "./queue-graph.js";
export {
  foldLanes,
  type QueueLaneEconomics,
  type QueueLaneFoldInput,
  renderLanesHuman,
  selectLane,
} from "./queue-lanes.js";
export {
  claimScope,
  defaultLeaseTtlMs,
  earliestTakeoverAtIso,
  evaluateClaimPreconditions,
  foldActiveLeases,
  isLeaseStale,
  leaseConflict,
  leaseHeartbeatAgeMs,
  makeLeaseId,
  type QueueClaimPrecondition,
  type QueueLeaseConflict,
  renewalCadenceMs,
} from "./queue-lease.js";
export {
  clearObservedRecord,
  conditionTypeForCause,
  createParkRecord,
  defaultParkRecheckMs,
  evaluateParkPass,
  evaluateParkRecord,
  hasDuplicateActiveParks,
  latestParkRecords,
  observationGapMs,
  parkConditionForCause,
  type QueueParkContext,
  type QueueParkPass,
  recoveredRecord,
  releasedParkRecord,
} from "./queue-park.js";
export {
  boundQueuePlanData,
  boundQueueReadData,
  computeQueueSchedule,
  isDeclaredBlockingReason,
  QUEUE_NEXT_DEFAULT,
  type QueueHumanData,
  type QueueSchedule,
  type QueueScheduleOptions,
  renderQueueHuman,
  renderQueueOverlapHuman,
} from "./queue-precedence.js";
export {
  isCloseRank,
  isPreemptionAction,
  preemptionBlock,
  preemptionParkCause,
  rankClassIndex,
  resolveRankClass,
} from "./queue-rank.js";
export {
  closeClassOf,
  evaluateQueueReadiness,
  QUEUE_SCHEDULER_CONDITION_ORDER,
  type QueueCiFact,
  type QueueCloseFact,
  type QueueDeployExpectation,
  type QueueDeployFacts,
  type QueueDeployVerdictFact,
  type QueueEntryCheapFacts,
  type QueueParkEvaluation,
  type QueueParkEvaluationState,
  type QueuePlanFact,
  type QueueProviderFact,
  type QueueReadiness,
  type QueueSchedulerFacts,
  type QueueWorkItemFact,
} from "./queue-readiness.js";
export { evaluateQueueReady, renderQueueReadyHuman } from "./queue-ready.js";
export {
  activeHeavyLease,
  isHeldByWeight,
  type QueueWeightLoad,
  type QueueWeightResolution,
  resolveQueueWeight,
  weightLoads,
} from "./queue-weight.js";
export {
  attemptOutOfSeamEvidenceWrite,
  collectRetro,
  evaluateRetroTruthChecks,
  exportRetroEvidence,
  isImplementedRetroLevel,
  RETRO_ENGINE_CHAIN_ANCHOR,
  RETRO_ENGINE_DEFAULT_LEVEL,
  RETRO_ENGINE_EVIDENCE_SCHEMA,
  RETRO_ENGINE_REPORT_SCHEMA,
  RETRO_ENGINE_TRUTH_CHECKS,
  RETRO_TARGET_SELECTION_ORDER,
  type RetroCollectDeps,
  type RetroExportDeps,
  type RetroExportOutcome,
  type RetroReportDeps,
  type RetroTruthCheckInput,
  type RetroTruthCheckOptions,
  recordMemoryAuditRun,
  reportRetro,
  retroLevelRefusalHint,
  selectRetroTarget,
} from "./retro.js";
export {
  reviewFlowFor,
  reviewRunId,
} from "./review-flow.js";
export {
  classifyPruneCandidate,
  computeDbCutoffMs,
  computeDbLiveBoundaryMs,
  isLiveDbSession,
  type PruneCandidateDecision,
  type PruneCandidateFact,
  renderSessionAdminHuman,
  selectPruneCandidates,
} from "./session-admin.js";
export { sha256Hex } from "./sha256.js";
export {
  computeSpendReport,
  type SpendAbsence,
  type SpendFoldOutcome,
  spendDigestSection,
  spendTruncationWarning,
  windowSpendEvidence,
} from "./spend.js";
export {
  buildSpendChangeReport,
  isSpendChangeBreakdown,
  type SpendChangeInput,
  spendChangeFigureIds,
  spendChangeTokens,
} from "./spend-change.js";
export { renderSpendChangeHuman } from "./spend-change-text.js";
export {
  joinFigures,
  joinSpendByRunId,
  type SpendJoinEvent,
  type SpendJoinGateEvent,
  type SpendJoinInput,
  type SpendJoinPhaseEvent,
  type SpendJoinRecord,
  type SpendJoinReportPhase,
} from "./spend-join.js";
export { renderSpendHuman, type SpendHumanOptions } from "./spend-text.js";
// The delivery static-check resolution and failing-file extraction (GH-581).
export {
  extractFirstFailingFile,
  failingDiagnosticExcerpt,
  parseStaticCheckCitations,
  resolveStaticChecks,
  type StaticCheckCitationsParse,
  type StaticCheckResolution,
} from "./static-checks.js";
export { aggregateStatus, evaluateStatusFindings, renderStatusHuman } from "./status.js";
export {
  attributedValue,
  attributeStep,
  joinAttributionSubstrates,
  type TelemetryAttribution,
  type TelemetryAttributionInput,
  type TelemetryAttributionSubstrates,
  type TelemetryClaimedIdentity,
  type TelemetrySessionIdentity,
} from "./telemetry-attribution.js";
export {
  decodeTelemetryStepFrame,
  emptyIngestTally,
  TELEMETRY_IGNORED_FRAME_TYPES,
  type TelemetryFrameContext,
  type TelemetryFrameOutcome,
  type TelemetryIngestTally,
  type TelemetrySessionTotals,
  type TelemetrySessionTotalsReader,
  tallyFrame,
  tallyIngestDegradation,
} from "./telemetry-ingest.js";
export {
  classifyVerifyChange,
  classifyVerifyDocument,
  EvaluateVerifyChange,
  formatVerifySummary,
  type VerifyChangeSuccessData,
  type VerifyChangeVerdict,
  type VerifyDocumentClassification,
  type VerifyDocumentReady,
  type VerifyEvidence,
  type VerifyFailure,
  type VerifyFailureKind,
  type VerifyLedgerEvaluation,
  type VerifyRegistryEvidence,
} from "./verify-change.js";
export {
  artifactMatches,
  deployDecisiveEvidence,
  evaluateDeploy,
  projectDeployReport,
  renderStepEvidence,
} from "./verify-deploy.js";
export {
  buildQualityGatesDiagnostics,
  evaluateDeclaredBattery,
  evaluateHeadCi,
  evaluateQualityGateEvidence,
  evaluateQualityGatesAdmission,
  evaluateVerifyGates,
  expectedSetValid,
  isFullHexSha,
  isSafeQualityGatesDiagnosticPath,
  parseQualityGatesDiagnostics,
  parseQualityGatesRunDurations,
  parseSystemicBaseFailureRecord,
  type QualityGatesBoundOrigin,
  type QualityGatesBoundResolution,
  qualityGatesDiagnosticTail,
  renderVerifyGatesFailureSummary,
  renderVerifyGatesHuman,
  resolveOpenPr,
  resolveQualityGatesBoundMs,
  serializeQualityGatesDiagnostics,
  serializeQualityGatesRunRecord,
  serializeSystemicBaseFailureRecord,
  systemicBaseFailureRefusalDetail,
  type VerifyGatesAbsence,
  type VerifyGatesCheckRunPage,
  type VerifyGatesDetail,
  type VerifyGatesEvaluation,
  type VerifyGatesFacts,
  type VerifyGatesNotAttempted,
  type VerifyGatesOpenPrPage,
  type VerifyGatesReadFailure,
  type VerifyGatesReadFailureReason,
  type VerifyGatesReadResult,
  type VerifyGatesRepositoryFacts,
  type VerifyGatesWorkflowFacts,
  type VerifyGatesWorkItem,
  verifyGatesUnknownIdentity,
} from "./verify-gates.js";
export {
  blockingMembersOf,
  type CrossRepositoryMemberOutcome,
  crossRepositoryReport,
  evaluateCrossRepositoryGates,
  evaluateCrossRepositoryMember,
  isCrossRepositoryVerifyGatesReport,
  memberCiReading,
  memberVerdict,
  renderCrossRepositoryVerifyGatesHuman,
  type VerifyGatesMemberReads,
} from "./verify-gates-members.js";
export {
  extractVerifySuiteMapNode,
  renderSuiteMapCauseLine,
  renderVerifyGatesNarrowedFailureSummary,
  resolveVerifySuiteBreadth,
  resolveVerifySuiteMap,
  resolveVerifySuiteMapFromConfig,
  suiteBreadthCitationOf,
  suiteMapReadOfDocument,
  VERIFY_SUITE_MAP_BRANCH_KEY,
  type VerifySuiteBreadthCitation,
  type VerifySuiteBreadthEvaluation,
  type VerifySuiteBreadthWorkflowFacts,
  type VerifySuiteMapNode,
} from "./verify-gates-suite-map.js";
export {
  boundWatchLine,
  createWatchProjection,
  type WatchLine,
  type WatchProjection,
} from "./watch-stream.js";
export {
  buildWatchdogTeardownData,
  buildWatchdogVerdictData,
  classifyWatchdogLiveness,
  evaluateWatchdogPreflight,
  isLaneWorkspacePath,
  planWatchdogRestoration,
  readWatchdogSignals,
  type WatchdogLivenessEvaluation,
  type WatchdogPlannedAction,
  type WatchdogPreflightBuildInput,
  type WatchdogPreflightEvaluation,
  type WatchdogRestorationPlan,
  watchdogPreservedRefName,
} from "./watchdog.js";

/* ---------------------- coordinator supervision (GH-241) ----------------- */

// The security/data acceptance phase-order guard (GH-438 PH-02; AC-08).
// The acceptance-path immutability guard (GH-438 PH-05; AC-08, DEC-08).
export {
  ACCEPTANCE_AUTHOR_IDENTITY,
  ACCEPTANCE_PHASE_ORDER_FLAGS,
  type AcceptancePathDeclaration,
  type AcceptancePathDocument,
  type AcceptancePathGuardInput,
  type AcceptancePathViolation,
  type AcceptancePhaseOrderDocument,
  type AcceptancePhaseOrderInput,
  type AcceptancePhaseOrderPhase,
  type AcceptancePhaseOrderViolation,
  acceptancePathViolation,
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  declaredAcceptanceTestPaths,
} from "./acceptance-guard.js";
/** The derived aging ladder (GH-287 F-3; DEC-3, DEC-9). */
export {
  actionOpenDays,
  evaluateActionAging,
  secondMissReached,
} from "./action-aging.js";
/** Explicit two-plane closure and the list projection (GH-287 F-4; DEC-4, DEC-11). */
export {
  type ActionClosureEvaluation,
  actionClosures,
  actionListEntry,
  actionPlanes,
  closeRetroAction,
  evaluateActionClosure,
  listRetroActions,
  verificationWindowState,
} from "./action-closure.js";
/** The retro action-registry filing gate and improvement-window projection (GH-287 F-1/F-2/F-5). */
export {
  ACTION_PLACEHOLDER_TRACKER_TOKENS,
  type ActionFilingValidation,
  actionArtifactPlaneOpen,
  actionWindowEntries,
  fileRetroAction,
  validateActionFiling,
} from "./action-filing.js";
export {
  type ActionWindowEntry,
  openActionCount,
  windowAtLimit,
  windowDisclosure,
  windowDisclosures,
} from "./action-window.js";
// GH-438 PH-05: waiver validation and audited gate.run payload helpers.
export {
  buildObligationWaiverGateRunPayload,
  isWaiverApproverRole,
  type ObligationWaiverRequest,
  type ObligationWaiverValidated,
  type ObligationWaiverValidation,
  obligationWaiverEventKey,
  validateObligationWaiver,
  WAIVER_APPROVER_ROLES,
  type WaiverApproverRole,
} from "./blockers.js";
/** The built-in ceremony folds and renderers (GH-296 F-3). */
export {
  CEREMONY_ASSESSMENT_VERDICTS,
  CEREMONY_BUILTIN_SCHEMAS,
  CEREMONY_CHECK_STATE_VALUES,
  CEREMONY_DECLARED_CHECKS,
  CEREMONY_FOLLOW_THROUGH_SCHEMA,
  CEREMONY_RETRO_ACTIONS_SCHEMA,
  CEREMONY_RETRO_EVIDENCE_SCHEMA,
  CEREMONY_RETRO_INSIGHTS_SCHEMA,
  CEREMONY_ROLLOVER_REASONS,
  ceremonyBuiltinConforms,
  ceremonyFollowThroughItems,
  renderCeremonyFollowThrough,
  renderCeremonyRetroActions,
  renderCeremonyRetroEvidence,
  renderCeremonyRetroInsights,
} from "./ceremony-builtins.js";
/** Ceremony measurement and the committed comparison record (GH-296 F-8). */
export {
  buildCeremonyComparison,
  CEREMONY_TREND_TOKENS,
  type CeremonyComparisonBefore,
  type CeremonyComparisonInput,
  type CeremonyMeasurementFold,
  type CeremonyMeasurementRun,
  ceremonyComparisonHonestyViolations,
  ceremonyP90Ms,
  foldCeremonyMeasurement,
} from "./ceremony-comparison.js";
/**
 * The ceremony declaration validator (GH-296 F-2): one pure validator over the
 * closed vocabulary, bounds, and scope-key derivation, shared by built-ins and
 * project declarations.
 */
export {
  CEREMONY_DECLARATION_INVALID,
  type CeremonyDeclarationFailure,
  type CeremonyDeclarationValidation,
  type CeremonyDeclarationValidationOptions,
  ceremonyDeclarationDigest,
  ceremonyExecutableField,
  ceremonyScheduleTrigger,
  ceremonySingleTriggerLabel,
  ceremonyTriggerLabels,
  ceremonyUtf8Bytes,
  validateCeremonyDeclaration,
  validateCeremonyDocument,
} from "./ceremony-declaration.js";
/** The ceremony intake resolution (GH-296 F-1, F-2, F-4, F-9). */
export {
  type CeremonyIntake,
  type CeremonyIntakeFailure,
  type CeremonyIntakeFailureCode,
  type CeremonyIntakeOutcome,
  type CeremonyIntakeRequest,
  type CeremonyRunIdentity,
  ceremonyNoteLevel,
  deriveCeremonyCadenceWindow,
  explicitTriggerResolution,
  isCeremonyScopeKeyDerivation,
  matchDeclaredTrigger,
  resolveCeremonyIntake,
  validateCeremonyNoteForDeclaration,
} from "./ceremony-intake.js";
/** The mirror-sync planning module (GH-296 F-3, NFR-12). */
export {
  CEREMONY_MIRROR_REPORT_SCHEMA,
  CEREMONY_MIRROR_TARGET_SCHEMA,
  type CeremonyMirrorPlan,
  type CeremonyMirrorPlanInput,
  type CeremonyMirrorTargetPlan,
  planCeremonyMirror,
} from "./ceremony-mirror.js";
/** The project ceremony registry (GH-296 F-6). */
export {
  buildCeremonyRegistry,
  type CeremonyDeclarationDocumentFacts,
  type CeremonyOrigin,
  type CeremonyRegistry,
  type CeremonyRegistryEntry,
  type CeremonyRegistryFailure,
  type CeremonyRegistryRead,
  ceremonyProjectEntries,
  ceremonyRegistryEntry,
  ceremonyRegistryIds,
} from "./ceremony-registry.js";
/** Ceremony resume (GH-296 F-4): torn refusal and first-unverified restart. */
export {
  type CeremonyResumeRequest,
  resumeCeremony,
  validateCeremonyStepSequence,
} from "./ceremony-resume.js";
/** The retro ceremony module (GH-296 F-9; GH-287 F-7 producer). */
export {
  ACTION_ARTIFACT_VERDICTS,
  type ActionArtifactVerdict,
  type CeremonyRegistryAction,
  ceremonyFollowThroughFirst,
  isCeremonyLevelName,
  missingRetroNoteMembers,
  RETRO_FIXED_MEMBERS,
  RETRO_LEVEL_TRIGGER_LABELS,
  retroActionCeremonyFacts,
  retroDeclarationShape,
  retroLevelForTrigger,
  retroLevelOf,
  retroLevelTriggerLabel,
} from "./ceremony-retro.js";
/** The ceremony runner engine (GH-296 F-4, F-8). */
export {
  CEREMONY_NIGHT_WATCH_CHECKS,
  type CeremonyCarriedSummary,
  type CeremonyEngineFailure,
  type CeremonyRunData,
  type CeremonyRunEnvironment,
  type CeremonyRunOutcome,
  type CeremonyRunRequest,
  type CeremonyStepOutcome,
  compactCeremonyCarried,
  declarationHasSyncStep,
  executeCeremonyAgenda,
  flattenCeremonyAgenda,
  runCeremony,
} from "./ceremony-run.js";
/** Ceremony schedule evaluation and catch-up (GH-296 F-5). */
export {
  CEREMONY_CATCH_UP_LOOKBACK,
  type CeremonyCatchUpCeremony,
  type CeremonyCatchUpDisposition,
  type CeremonyCatchUpOutcome,
  type CeremonyCatchUpReport,
  type CeremonyCatchUpRequest,
  type CeremonyCatchUpRunData,
  type CeremonyCatchUpTarget,
  type CeremonyRemovedTarget,
  catchUpCeremonies,
  catchUpScopeKey,
  ceremonyCadencePeriodMs,
  ceremonyWindowRecorded,
  dueCeremonyWindows,
  evaluateCeremonySchedule,
} from "./ceremony-schedule.js";
/** The single-source ceremony tier engine (GH-296 F-7). */
export {
  type CeremonyTierEvidence,
  type CeremonyTierInput,
  type CeremonyTierObligation,
  ceremonyPhaseSetForVariant,
  ceremonyTierIntake,
  evaluateCeremonyTier,
  NO_CEREMONY_TIER_EVIDENCE,
} from "./ceremony-tier.js";
export {
  type CoordinatorRestartAdmission,
  evaluateCoordinatorRestartAdmission,
  nextRestartOrdinal,
} from "./coordinator-admission.js";
export {
  type CoordinatorEscalationPayload,
  type CoordinatorQuestionSlice,
  escalationOptions,
  isCoordinatorEscalationRef,
  isEscalationState,
  isReservedEscalationQuestion,
  projectEscalationState,
  projectReservedSlotQuestions,
} from "./coordinator-escalation.js";
export {
  boundEvidence,
  type CoordinatorEvidenceFacts,
  type CoordinatorStuckEvaluation,
  evaluateStuck,
  utf8ByteLength,
} from "./coordinator-evidence.js";
export {
  ageFallbackBoundMs,
  type CoordinatorClaimDecision,
  type CoordinatorClaimFacts,
  type CoordinatorLease,
  type CoordinatorLeaseFoldInput,
  decideCoordinatorClaim,
  foldCoordinatorLease,
  leaseAgeMs,
} from "./coordinator-fence.js";
export {
  type CoordinatorLifecycleDecision,
  type CoordinatorLifecycleFacts,
  type CoordinatorPriorSession,
  decideLifecycle,
  lifecycleEffect,
} from "./coordinator-lifecycle.js";
export {
  type CoordinatorObservationFacts,
  persistedTickVerdict,
  progressingTickVerdict,
  projectCoordinatorObservation,
} from "./coordinator-observe.js";
export { coordinatorUnitIdentity, projectCoordinatorRegime } from "./coordinator-regime.js";
export {
  type CoordinatorWakeEvaluation,
  type CoordinatorWakeFacts,
  type CoordinatorWakeHead,
  type CoordinatorWakeKey,
  evaluateWake,
  wakeKeyFor,
} from "./coordinator-wake.js";
/**
 * The pure lane-push rules (GH-416 F-1, F-3, F-5; DM-1..DM-5): the structural
 * branch resolution, the act-to-record mapping, the evidence references, the
 * newest-matching-record selection, and the record-to-status projection.
 */
export {
  type LanePushActVerdict,
  type LanePushRefusalReason,
  type LanePushResolution,
  lanePushEvidenceRefsOf,
  lanePushFactOf,
  lanePushVerdictOfAct,
  newestLanePushForAttempt,
  resolveLanePushBranch,
} from "./dispatch-lane-push.js";
export {
  createEventProjector,
  EVENT_PROJECTION_MAX_PER_TOPIC_PER_TICK,
  EVENT_TOPICS,
  type EventProjector,
  type EventProjectorOptions,
  type EventTopic,
  type ProjectedEvent,
  type ProjectionWatermarkEntry,
} from "./event-projection.js";
// The host-level evidence vault pure rules (GH-438 PH-03; AC-10, AC-11, AC-12).
export {
  buildEvidenceRecord,
  evidenceAvailabilityOf,
  evidenceBodyCapRefusal,
  evidenceChangeCapRefusal,
  evidenceDefaultTrustLevel,
  evidenceEnvironmentFingerprint,
  evidenceIntegrityMatches,
  evidenceKeepRoleRefusal,
  evidencePutRoleRefusal,
  evidenceQualifiedChangeId,
  evidenceReadRefusal,
  evidenceRetentionExpired,
  evidenceVaultRoot,
  evidenceVaultRules,
  isEvidenceContentHash,
  isEvidenceKeepRole,
  isEvidencePutRole,
  isEvidenceSafeSegment,
  isEvidenceTrustLevel,
  markEvidenceKept,
  parseEvidenceRecord,
  validateEvidenceContext,
  validateEvidencePut,
} from "./evidence-vault.js";
export {
  buildFindingRaise,
  buildFindingTransition,
  buildReviewVerdict,
  buildVerdictClosures,
  classifyReviewSeatRound,
  FINDING_OPEN_STATUSES,
  type FindingRaiseInput,
  type FindingTransitionInput,
  type FoldedFinding,
  findFinding,
  findingRouteOf,
  foldFindings,
  isFindingOpen,
  isFindingSettled,
  isMechanicalRaiser,
  isReviewFindingId,
  nextFindingId,
  parseReviewSeatRecord,
  type ReviewEventBuild,
  type ReviewEventRequest,
  type ReviewSeatRecord,
  type ReviewSeatReplacedIdentity,
  type ReviewSeatRoundClassification,
} from "./finding-lifecycle.js";
export {
  draftHandover,
  emitHandoverDocument,
  emitHandoverEntry,
  emptyHandoverDocument,
  type HandoverDocumentParse,
  type HandoverEntryParse,
  type HandoverIssue,
  handoverDocumentBytes,
  handoverDocumentOverBound,
  handoverEntryBytes,
  handoverEntryOf,
  handoverEntryOverBound,
  isHandoverEvidenceKind,
  isHandoverPhase,
  isToolEventTime,
  parseHandoverEntryValue,
  parseHandoverValue,
  previousPhaseOf,
  unrecordedEvidenceRuns,
  withHandoverEntry,
} from "./handover-draft.js";
export {
  detectPriorNamespace,
  MIGRATION_ROOT_CLASSES,
  migrationAdvisory,
  migrationBackupRoot,
  migrationRoots,
  PRIOR_NAMESPACE_NAMES,
  priorNamespacePaths,
} from "./install-migration.js";
/**
 * The migration domain (GH-365 F-3, DM-5..DM-8): the plan builder and decision
 * table, the digest facts, the apply step, the manifest, and the three declared
 * root classes. Pure over injected facts; no ambient clock, filesystem or env.
 */
export {
  applyMigrationPlan,
  type MigrationApplyFailureCode,
  type MigrationApplyResult,
  migrationBackupPath,
  migrationStamp,
} from "./install-migration-apply.js";
export {
  entryFacts,
  factsEqual,
  type MigrationEntryFacts,
  type MigrationFileFact,
} from "./install-migration-digest.js";
export {
  buildMigrationManifest,
  type MovedEntry,
  movedEntries,
  serializeMigrationManifest,
  validateMigrationManifestPayload,
  validateMigrationPlanPayload,
} from "./install-migration-manifest.js";
export {
  buildMigrationPlan,
  type MigrationPlan,
  migrationConflictPaths,
  type PlannedEntry,
  type PlannedRoot,
  planRootsData,
} from "./install-migration-plan.js";
export {
  composeVerdict,
  decideDerived,
  decideNonDerived,
  type NonDerivedDecisionInput,
} from "./install-migration-table.js";
/* ------------------------ loop supervision (GH-348) ---------------------- */
export {
  detectionBoundMs,
  historyReference,
  LOOP_RESTART_DELAYS_MS,
  restartDelayMs,
  SHIPPED_DETECTION_BOUND_MS,
  totalBackoffMs,
} from "./loop-backoff.js";
export {
  type LoopLogAppendPlan,
  logByteLength,
  planLogAppend,
  renderLogLine,
} from "./loop-log.js";
export {
  LOOP_PROMPT_PRIMITIVES,
  type LoopPromptPrimitive,
  loopPromptFor,
  loopSessionTitle,
  loopStopInstruction,
  promptNamesPrimitives,
} from "./loop-prompt.js";
export {
  booleanStatusKeys,
  foldedStopMode,
  foldLoopStop,
  isStopFolded,
  type LoopStatusFacts,
  type LoopStopFold,
  orderDegradations,
  projectLoopStatus,
  renderStatusBlock,
} from "./loop-status.js";
export {
  artifactAdvancedSince,
  artifactInstantOf,
  evaluateLoopVerdict,
  evidenceCorpus,
  LOOP_MAX_EVIDENCE_BYTES,
  type LoopVerdictInput,
  type LoopVerdictResult,
  MERGE_TRANSACTION_RECORD_KIND,
  observeProgress,
} from "./loop-verdict.js";
// The obligation mutation's pure decision (GH-437 F-06; AC-09, DEC-09, OQ-04).
export {
  isMutationFaultSetName,
  mutationStatusOf,
  OBLIGATION_FAULT_SET_REFUSAL_CODE,
  type ObligationMutationInput,
  type ObligationMutationOutcome,
  type ObligationMutationRefusal,
  obligationFaultSetPath,
  parseMutationFaultSet,
  type ResolvedMutationObligation,
  resolveMutationObligation,
  runObligationMutation,
} from "./obligation-mutate.js";
// The obligation run's pure decision (GH-438 PH-04; AC-02, AC-03, AC-09).
export {
  buildObligationGateRunPayload,
  evaluateObligationRunStaleness,
  isObligationRunScope,
  type ObligationRunInput,
  type ObligationRunOutcome,
  type ObligationRunRefusal,
  obligationDigestOf,
  obligationEnvironmentFingerprint,
  obligationGateRunEventKey,
  obligationRedKindOfOutput,
  obligationWatchlistDigest,
  parseObligationCounts,
  type ResolvedRunObligation,
  type ResolvedRunSelection,
  resolveObligationRunCommand,
  resolveObligationTestPath,
  runObligationLeg,
  selectObligationRunTargets,
} from "./obligation-run.js";
// The obligation status, red-kind and guard rules (GH-438 PH-02; AC-01, AC-03).
export {
  classifyObligationRun,
  isGreenObligationStatus,
  isRedObligationKind,
  type ObligationAttemptResult,
  type ObligationClassification,
  type ObligationGuardIssue,
  type ObligationRunFacts,
  obligationExpectedOnBaseOf,
  obligationGuardIssues,
  obligationMethodOf,
} from "./obligation-status.js";
// GH-438 PH-05: obligation watchlists, touched paths and owner gates (AC-05, DEC-06).
export {
  computeObligationWatchlist,
  normalizeWatchlistPath,
  OBLIGATION_WATCHLIST_CATEGORIES,
  OBLIGATION_WATCHLIST_CI_WORKFLOW_PATHS,
  OBLIGATION_WATCHLIST_TEST_CONFIG_PATHS,
  type ObligationWatchlist,
  type ObligationWatchlistCategory,
  type ObligationWatchlistEntry,
  type ObligationWatchlistInput,
  type ObligationWatchlistPath,
  type ObligationWatchlistReport,
  type ObligationWatchlistTouch,
  obligationWatchlistReport,
  relativeImportSpecifiers,
  type WatchedOwnerGate,
  type WatchlistFileReader,
  watchlistCategoryOfPath,
  watchlistOwnerGatesOf,
} from "./obligation-watchlist.js";
/**
 * The derived phase commit message (GH-436 F-8, AC-12, AC-13): the verb-phrase
 * title lint and the subject/body derivation with no model call.
 */
export {
  derivePhaseCommitMessage,
  PHASE_COMMIT_BODY_MAX_COLUMNS,
  PHASE_COMMIT_BODY_MAX_LINES,
  type PhaseCommitDerivation,
  type PhaseCommitFacts,
  phaseCommitBodyLines,
} from "./phase-commit-message.js";
/**
 * The project group configuration validator (GH-309 F-1, F-2, OQ-1): the
 * pinned load-time rules and the declared-member resolution helpers.
 */
export {
  projectGroupDeclared,
  projectGroupMemberSelectors,
  selectProjectGroups,
  validateProjectGroupsDocument,
} from "./project-groups.js";
// The pure opt-in resource accounting rules (GH-593 PH-01; API-01, API-03):
// settings validation, record builders, unique overlap join, coverage and the
// bounded report section.
export {
  buildResourceReport,
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  joinResourceSamples,
  RESOURCE_DEFAULTS,
  type ResourceReportInput,
  type ResourceSampleInput,
  type ResourceSpanInput,
  type ResourcesSettings,
  resolveResourcesSettings,
} from "./resources.js";
export {
  isLargeChange,
  isReviewReader,
  REVIEW_READERS,
  type ReviewReader,
  type ReviewRoundFinding,
  type ReviewRoundsAnswer,
  reviewRoundCeiling,
  reviewRoundsAllowed,
} from "./review-rounds.js";
/**
 * `state apply` — one operations list as one transaction (GH-436 F-7, AC-18):
 * the whole-list validation, the derived commit message and the transaction.
 */
export {
  deriveStateApplyMessage,
  parseStateApplyOperations,
  runStateApply,
  STATE_APPLY_COMMANDS,
  type StateApplyAppendRequest,
  type StateApplyCapsuleSnapshot,
  type StateApplyCommand,
  type StateApplyContractResult,
  type StateApplyMessageEntry,
  type StateApplyOperation,
  type StateApplyOutcome,
  type StateApplyParseResult,
  type StateApplyReport,
  type StateApplyRequest,
  type StateApplyRuntime,
} from "./state-apply.js";
/** The pure steering domain (GH-298 F-1..F-10, DM-1..DM-6, DM-8). */
export {
  buildSteerCompleteData,
  buildSteerListData,
  buildSteerReadData,
  buildSteerSendData,
  composeSteerAsks,
  deriveSteerBoundary,
  deriveSteerLifecycle,
  evaluateSteerGuard,
  formatSteerMessageId,
  parseSteerTtl,
  planSteerRead,
  rankSteerMessages,
  renderSteerCompleteHuman,
  renderSteerListHuman,
  renderSteerReadHuman,
  renderSteerSendHuman,
  type SteerCompletionValidated,
  type SteerCompletionValidation,
  type SteerDerivedNote,
  type SteerGuardRequest,
  type SteerGuardVerdict,
  type SteerMessageValidation,
  type SteerReadPlanInput,
  type SteerSendValidated,
  type SteerSendValidation,
  type SteerTtlParse,
  type SteerValidationCode,
  type SteerValidationFailure,
  steerAgeMs,
  steerExpiresAt,
  steerTtlElapsed,
  validateSteerCompletion,
  validateSteerMessage,
  validateSteerSend,
} from "./steer.js";
export {
  buildCommandTelemetryRecord,
  buildStepDoneEvent,
  buildStepReopenEvent,
  type CommandTelemetryRecordInput,
  declaredStepIds,
  doneCountOf,
  evaluateCommandTelemetryBreaches,
  foldStepState,
  isStepId,
  phaseOfStep,
  reopenCountOf,
  type StepEventBuild,
  type StepEventRequest,
  type StepFold,
  type StepFoldEntry,
} from "./step-state.js";
/**
 * The supervision tri-state fold (GH-295 F-2..F-4, DEC-4, DEC-5): pure
 * classification over artifact facts, the report-count derivation, the lane
 * bound, and the evidence byte bound.
 */
export {
  boundSupervisionEvidence,
  boundSupervisionLanes,
  classifySupervision,
  type SupervisionClassification,
  summarizeSupervision,
} from "./supervise.js";
export { protectedTouches } from "./surface-map.js";
// GH-340 API-1: the pure multi-tracker integrations, resolution, routing and identity model.
export {
  computeIssueIdentity,
  computeMembershipRevisionDigest,
  detectProductIntegrationLegacyAmbiguity,
  formatTrackerRef,
  parseTrackerRef,
  planTrackerTransfer,
  resolveTrackerWorkItem,
  routeTrackerOperation,
  validateMembershipRevisionSnapshot,
  validateProductIntegrations,
  validateProductMembershipsDocument,
} from "./tracker-identity.js";
export {
  buildWorkflowCompletionEvent,
  buildWorkflowNext,
  buildWorkflowReopenEvent,
  buildWorkflowStatus,
  completionCountOf,
  deriveWorkflowShape,
  evaluateWorkflowGuard,
  foldWorkflowState,
  isWorkflowReopenReason,
  type LateFlagConfirmationReopen,
  mergeWorkflowTransitions,
  nextWorkflowStep,
  planLateFlagConfirmationReopen,
  planWorkflowCompletion,
  WORKFLOW_GUARD_FACTS,
  WORKFLOW_LIFECYCLE_PHASE_STATES,
  WORKFLOW_OPERATIONS,
  WORKFLOW_REOPEN_REASON,
  WORKFLOW_STATE_GUARD_FACTS,
  WORKFLOW_STATE_GUARDS,
  type WorkflowCompletionAppend,
  type WorkflowCompletionPlan,
  type WorkflowCriteriaProvedObservation,
  type WorkflowFold,
  type WorkflowGuardEvaluation,
  type WorkflowGuardFact,
  type WorkflowGuardFacts,
  type WorkflowGuardVerdict,
  type WorkflowInput,
  type WorkflowJudgment,
  type WorkflowStepPosition,
  type WorkflowTransition,
  type WorkflowTransitionMerge,
  workflowBundleOf,
  workflowCriteriaProvedOf,
  workflowFactSourceOf,
  workflowJudgmentOf,
  workflowPhaseOf,
  workflowStateOf,
  workflowTransitionsOf,
} from "./workflow-state.js";
