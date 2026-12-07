/**
 * The host-local read-telemetry contract (GH-436 F-8; DEC-08, DEC-17;
 * design pack 05-context-bundles).
 *
 * Runtime-neutral by construction: types plus `as const` data only. A read
 * record lives in a host-local JSONL store under the configured state root and
 * is never committed. One record is written per bundle and per on-demand fetch,
 * naming the role, the phase, the section, the reason and the tool's own time.
 */

/** The read-telemetry record schema name (DEC-08). */
export const READ_TELEMETRY_SCHEMA_NAME = "delivery.read-telemetry" as const;

/** The read-telemetry record schema version (DEC-08). */
export const READ_TELEMETRY_SCHEMA_VERSION = "v1" as const;

/** The read-telemetry record schema identifier (DEC-08). */
export const READ_TELEMETRY_SCHEMA_ID =
  `${READ_TELEMETRY_SCHEMA_NAME}.${READ_TELEMETRY_SCHEMA_VERSION}` as const;

/** The host-local store file name under the configured state root (DEC-08). */
export const READ_TELEMETRY_FILE = "read-telemetry.jsonl" as const;

/** The two read kinds a record distinguishes: a bundle and an on-demand fetch. */
export const READ_TELEMETRY_KINDS = ["bundle", "fetch"] as const;

/** One read kind. */
export type ReadTelemetryKind = (typeof READ_TELEMETRY_KINDS)[number];

/** The record keys every read record carries (DEC-08, AC-05). */
export const READ_TELEMETRY_REQUIRED_KEYS = [
  "schemaVersion",
  "kind",
  "role",
  "occurredAt",
] as const;

/** The record keys a read record may carry (DEC-08, AC-05). */
export const READ_TELEMETRY_OPTIONAL_KEYS = [
  "phase",
  "section",
  "reason",
  "revision",
  "bundleHash",
  "bytes",
] as const;

/** One host-local read record; the time is the tool's, never an agent's. */
export type ReadTelemetryRecord = {
  readonly schemaVersion: typeof READ_TELEMETRY_SCHEMA_ID;
  readonly kind: ReadTelemetryKind;
  readonly role: string;
  readonly occurredAt: string;
  readonly phase?: string;
  readonly section?: string;
  readonly reason?: string;
  readonly revision?: number;
  readonly bundleHash?: string;
  /** The bytes a bundle served; the served-read amplification folds these. */
  readonly bytes?: number;
};
