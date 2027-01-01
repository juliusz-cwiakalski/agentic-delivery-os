/**
 * `@delivery-os/adapters/file` — file I/O adapter subpath.
 * Supplies line-preserving configuration facts and platform file acquisition.
 */

export {
  type CapsuleRuntimeOptions,
  createCapsuleFileRuntime,
  nodeCapsuleFileSystemFacts,
} from "./capsule.js";
export {
  ceremonyArtifactsDirectory,
  ceremonyArtifactsDirectoryName,
  createCeremonyArtifactStore,
} from "./ceremony-artifacts.js";
export {
  CEREMONY_DECLARATIONS_FILE_NAME,
  type CeremonyDeclarationDocumentRead,
  type CeremonyDeclarationFileSystem,
  ceremonyDeclarationDocumentPath,
  nodeCeremonyDeclarationFileSystem,
  parseCeremonyNoteText,
  readCeremonyDeclarationDocument,
} from "./ceremony-declarations.js";
export {
  type CeremonyLifecycleTransitionFact,
  type CeremonyTierContextFileSystem,
  type CeremonyTierContextFiles,
  ceremonyTierEvidenceFromLifecycle,
  nodeCeremonyTierContextFileSystem,
  planTierOf,
  readCeremonyTierContextFiles,
} from "./ceremony-tier-context.js";
export {
  type ChangeFolderFileSystem,
  type ChangeFolderLookup,
  type ChangeFolderRequest,
  locateChangeFolder,
  relativeChangeFolder,
  resolveChangeFolder,
} from "./change-folder.js";
export {
  type ChangeOpenItemsStoreOptions,
  changeLockFilePath,
  changeLockStateRoot,
  createChangeLockPort,
  createChangeOpenItemsStore,
  openItemsFileName,
} from "./change-open-items.js";
export { type CiWorkflowJobNamesRead, readCiWorkflowJobNames } from "./ci-workflow.js";
export {
  COMMITLINT_CONFIG_FILES,
  type CommitlintProbeChildResult,
  type CommitlintProbeOptions,
  type CommitlintProbeRunner,
  commitlintExecFileRunner,
  createCommitlintProbe,
  hasCommitlintConfig,
} from "./commitlint.js";
export {
  acquireFileConfig,
  type FileAcquisitionInput,
  type FileSystemFacts,
  type LaneWorktreeConfigOverlayFileStat,
  type LaneWorktreeConfigOverlayFileSystem,
  type LaneWorktreeConfigOverlayOwnershipFacts,
  type LaneWorktreeConfigOverrideRead,
  LOCAL_CONFIG_FILE_NAME,
  neutralEnvironmentFacts,
  nodeFileSystemFacts,
  type ProjectLaneWorktreeConfigOverlayInput,
  projectLaneWorktreeConfigOverlay,
  type RuntimePlatform,
  readCommittedConfigDocument,
  readLaneWorktreeConfigOverride,
  runtimePlatform,
} from "./config-source.js";
export {
  type ContractFileStoreOptions,
  contractFileName,
  createContractFileStore,
} from "./contract.js";
export {
  type LegacyFolderCandidate,
  type LegacyFolderResolution,
  readLegacyArtifact,
  resolveLegacyChangeFolder,
} from "./contract-legacy.js";
export {
  type AffectedRepositoryTarget,
  affectedRepositoryTargets,
  copyDecisionRecords,
  DECISION_RECORD_ID_PATTERN,
  type DecisionMirrorApplyResult,
  type DecisionRecordFileSystem,
  type DecisionRegisterRead,
  decisionRecordIdOf,
  decisionRecordIds,
  nodeDecisionRecordFileSystem,
  readDecisionRegister,
} from "./decision-register.js";
export {
  type DispatchAuthorityFact,
  dispatchAuthorityDocumentName,
  dualRunDispatchAuthority,
  listDispatchAuthority,
  readDispatchAuthority,
  readDispatchAuthorityFact,
} from "./dispatch-authority.js";
export {
  dispatchIdentityMarkerPath,
  ensureDispatchIdentityMarkerText,
  readDispatchIdentityMarkerText,
  replaceDispatchIdentityMarkerText,
} from "./dispatch-identity.js";
export {
  createNodeDispatchLogFileSystem,
  DISPATCH_LOG_FILE_MODE,
} from "./dispatch-logs.js";
export {
  createGateBatterySlotStore,
  GATE_BATTERY_SLOT_DIRECTORY,
  type GateBatterySlotStoreOptions,
} from "./gate-battery-slots.js";
export {
  type HostCredentialsConfigRead,
  type HostCredentialsFileSystem,
  nodeHostCredentialsFileSystem,
  readHostCredentialsConfig,
} from "./host-credentials-config.js";
export {
  createHostIndexAccess,
  type HostIndexAccess,
  type HostIndexRead,
  hostIndexDocumentPath,
  hostIndexExists,
  preserveCorruptHostIndex,
  readHostIndexFile,
  replaceHostIndexFile,
} from "./host-index-store.js";
export {
  classifyInstallDestination,
  createNodeInstallFilePort,
  INSTALL_ARTIFACT_MODE,
  INSTALL_DESTINATION_CLASSES,
  INSTALL_PROBE_BYTES,
  type InstallDestinationClass,
  isCompiledArtifactAtPath,
  isLauncherAtPath,
  LAUNCHER_TARGET_MARKER,
  launcherTargetOf,
  symlinkTargetOf,
} from "./install-destination.js";
export {
  INSTALL_PROFILE_MODE,
  readProfileText,
  writeProfileText,
} from "./install-profile.js";
export {
  INSTALL_RECORD_MODE,
  removeInstallRecord,
  writeInstallRecordText,
} from "./install-record.js";
export {
  enumerateStateRoots,
  type StateRootEnumeration,
  type StateRootFacts,
} from "./install-state-roots.js";
export {
  applyPromotionWrite,
  checkPromotionConfinement,
  type MemoryReadFileSystem,
  type PromotionWriteResult,
  readMemoryFacts,
} from "./memory-promotion.js";
export {
  type MemoryScanDirectoryEntry,
  type MemoryScanFileSystem,
  type MemoryScanResult,
  nodeMemoryScanFileSystem,
  scanMemoryTree,
} from "./memory-scan.js";
export {
  type MetricsBaselineReadInput,
  readMetricsBaselineLog,
  validateMetricsBaselineDocument,
} from "./metrics-baseline.js";
export { writeMetricsBaselineLog } from "./metrics-baseline-write.js";
export {
  extractMetricsBurnRateNode,
  readMetricsBurnRateNode,
} from "./metrics-config.js";
export {
  corpusRowsOfDocument,
  METRICS_CORPUS_BLOCK,
  METRICS_CORPUS_MAX_DEPTH,
  METRICS_CORPUS_MAX_FILES,
  type MetricsCorpusFileSystemFacts,
  type MetricsCorpusReadInput,
  scanMetricsCorpus,
} from "./metrics-corpus.js";
export {
  nodeOwnerHoldMarkerFileSystem,
  type OwnerHoldMarkerFileSystem,
  type OwnerHoldMarkerReadInput,
  ownerHoldMarkerPath,
  readOwnerHoldMarker,
} from "./owner-hold-marker.js";
export {
  type PlanArtifactRequest,
  readPlanArtifact,
} from "./plan-artifact.js";
export { readLocalPmContext } from "./pm-context.js";
export {
  nodePmNotesFileSystemFacts,
  type PmNotesEntryEdit,
  type PmNotesFileSystemFacts,
  type PmNotesParseResult,
  type PmNotesStageResult,
  type PmNotesTargetRead,
  type PmNotesTargetRequest,
  type PmNotesTextRead,
  parsePmNotesText,
  projectPmNotesCompleteness,
  readPmNotesTarget,
  readPmNotesText,
  stagePmNotesPhaseEntry,
} from "./pm-notes-parser.js";
export {
  nodeProductMembershipsFileSystem,
  type ProductMembershipsConfigFailure,
  type ProductMembershipsConfigRead,
  type ProductMembershipsFileSystem,
  readProductMembershipsConfig,
} from "./product-membership-config.js";
export {
  ensureProjectIdentityMarkerText,
  projectIdentityMarkerPath,
  readProjectIdentityMarker,
} from "./project-identity.js";
export {
  nodeProjectConfigFileSystem,
  type ProjectConfigFileSystem,
  type ProjectGroupsConfigRead,
  projectGroupsConfigPath,
  readProjectGroupsConfig,
} from "./projects-config.js";
export {
  type ProviderMigrateFileSystem,
  type ProviderMigrateSourceFile,
  type ProviderMigrateSourceKind,
  type ProviderMigrateSourceSkip,
  type ProviderMigrateSourceState,
  type ProviderMigrateSourcesFailure,
  type ProviderMigrateSourcesInput,
  type ProviderMigrateSourcesRead,
  readProviderMigrateSources,
} from "./provider-migrate-source.js";
export {
  type ProviderSimulateFixtureRead,
  readProviderSimulateFixture,
} from "./provider-simulate-fixture.js";
export {
  type BranchCommitPatch,
  createSecretScanner,
  SECRET_CONTENT_PATTERNS,
  SECRET_FILENAME_PATTERNS,
  type SecretScannerOptions,
  scanBranchCommitPatches,
} from "./secret-scan.js";
export {
  isStoreArtifactName,
  readStateRootArtifacts,
} from "./state-root-inventory.js";
export {
  nodeWorkspaceScanFileSystem,
  scanDeclaredWorkspaceMembers,
  type WorkspaceLocatedClone,
  type WorkspaceScanEntry,
  type WorkspaceScanFileSystem,
  type WorkspaceScanMember,
} from "./workspace-scan.js";
export {
  duplicateKeyField,
  type ParsedConfig,
  type ParsedYamlValue,
  parseConfigYaml,
  parseContractYaml,
  parserHostSwitchBlocked,
  parseYamlValue,
} from "./yaml-parser.js";
