/**
 * `@delivery-os/core` state service tier (GH-489): the `state.protocol.v1`
 * codec, the in-memory shard, the group-committed WAL, the single-instance lock,
 * the request router and the service-backed client. The socket transport and the
 * resident process are added at the adapters and CLI edges.
 */
export {
  createStateServiceEngine,
  loadComposedStateServiceEngine,
  loadVerifiedStateServiceEngine,
  type StateServiceEngine,
  type StateServiceEngineOptions,
  type StateServiceVerifiedLoad,
  stateServiceDigest,
  stateServiceKeyFamily,
} from "./engine.js";
export {
  acquireStateServiceLock,
  encodeStateServiceLock,
  parseStateServiceLock,
  readStateServiceLock,
  releaseStateServiceLock,
  type StateServiceAvailability,
  type StateServiceLockOutcome,
  stateServiceAvailability,
  stateServiceLockLive,
} from "./lock.js";
export {
  createStateServiceClient,
  createUnavailableStateStore,
  decideStateServiceComposition,
  STATE_SERVICE_AT_SEQ_CODE,
  STATE_SERVICE_UNAVAILABLE_CODE,
  type StateServiceClient,
  type StateServiceClientOptions,
  type StateServiceStoreDecision,
} from "./client.js";
export {
  completeStateServiceHello,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  isMonotoneStateServiceRequestId,
  negotiateStateServiceVersion,
  nextStateServiceRequestId,
  parseStateServiceFrame,
} from "./protocol.js";
export {
  createStateServiceServer,
  type StateServiceCommitOutcome,
  type StateServiceServer,
  type StateServiceServerHandlers,
  type StateServiceSession,
} from "./server.js";
export {
  createStateServiceGroupCommitWriter,
  encodeStateServiceSnapshot,
  loadStateServiceShard,
  parseStateServiceSnapshot,
  type StateServiceGroupCommit,
  type StateServiceGroupCommitWriter,
  type StateServiceLoadInput,
  type StateServiceLoadOutcome,
  type StateServiceWriteFailureCode,
  type StateServiceWriteResult,
  type StateServiceWriteTarget,
} from "./wal.js";
