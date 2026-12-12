/**
 * `@delivery-os/adapters/service` — the declared local-I/O subpath for the
 * resident state service (GH-489 API-3; DEC-02, DEC-03).
 *
 * Owns the node file/process edge (positioned append and flush, atomic 0600
 * snapshot, telemetry and audit artifacts, single-instance lock file) and the
 * local-only unix socket transport. It imports `@delivery-os/core/contracts`
 * only and no core implementation module.
 */
export { createNodeServiceEdge } from "./node-service-edge.js";
export {
  createNodeServiceClientTransport,
  createNodeServiceTransport,
  type NodeServiceClientTransportOptions,
  type NodeServiceTransportOptions,
} from "./transport.js";
