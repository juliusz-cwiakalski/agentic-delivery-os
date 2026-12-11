/**
 * `@delivery-os/core` state service tier (GH-489): the `state.protocol.v1`
 * codec and the in-memory shard. The socket transport, the resident process
 * and the client are added by the phases that own them.
 */
export {
  createStateServiceEngine,
  type StateServiceEngine,
  type StateServiceEngineOptions,
  stateServiceKeyFamily,
} from "./engine.js";
export {
  completeStateServiceHello,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  isMonotoneStateServiceRequestId,
  negotiateStateServiceVersion,
  nextStateServiceRequestId,
  parseStateServiceFrame,
} from "./protocol.js";
