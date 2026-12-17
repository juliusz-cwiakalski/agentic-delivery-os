/**
 * The single-instance service lock over an injected edge (GH-489 API-3;
 * DEC-02; AC-09, AC-16).
 *
 * Runtime-neutral: the adapter owns the exclusive create, the read, the remove
 * and the process liveness probe. The lock is liveness-first: an existing
 * record whose process is alive refuses the acquisition; a record whose process
 * is gone is stale and is replaced atomically. The lock lives in the verified
 * host root beside the socket, so exactly one service serves a host root.
 */
import type { StateServiceEdgePort, StateServiceLockRecord } from "#contracts";

/** The lock acquisition outcome. */
export type StateServiceLockOutcome =
  | { readonly state: "acquired"; readonly record: StateServiceLockRecord }
  | { readonly state: "held"; readonly holder: StateServiceLockRecord };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

/** Parse one lock record; undefined tells the caller the file is stale debris. */
export const parseStateServiceLock = (text: string): StateServiceLockRecord | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  const { token, pid, processStartMs, buildId, acquiredAtMs, scope } = parsed;
  if (typeof token !== "string" || token.length === 0) return undefined;
  if (!isInteger(pid) || pid <= 0) return undefined;
  if (!isInteger(processStartMs)) return undefined;
  if (typeof buildId !== "string" || buildId.length === 0) return undefined;
  if (!isInteger(acquiredAtMs)) return undefined;
  if (scope !== undefined && (typeof scope !== "string" || scope.length === 0)) return undefined;
  return {
    token,
    pid,
    processStartMs,
    buildId,
    acquiredAtMs,
    ...(scope === undefined ? {} : { scope }),
  };
};

/** Serialize one lock record as an LF-terminated JSON document. */
export const encodeStateServiceLock = (record: StateServiceLockRecord): string =>
  `${JSON.stringify(record)}\n`;

/** Read the current lock record, or undefined when absent or unparseable. */
export const readStateServiceLock = (
  port: StateServiceEdgePort,
  path: string,
): StateServiceLockRecord | undefined => {
  if (!port.exists(path)) return undefined;
  const text = port.readText(path);
  return text === undefined ? undefined : parseStateServiceLock(text);
};

type StateServiceLockLiveness =
  | { readonly state: "absent" }
  | { readonly state: "stale"; readonly record: StateServiceLockRecord }
  | {
      readonly state: "live";
      readonly record: StateServiceLockRecord;
      readonly identified: boolean;
    };

/**
 * The one core lock-liveness predicate (TDR-0095 D-1.8, DEC-09): a record is
 * live only while its pid is alive; it is identified live when the edge can
 * observe the process start time and it equals the recorded `processStartMs`.
 * A live pid whose start time cannot be observed (an edge without the
 * capability or an unreadable host source) is live but unidentified; a
 * different observed start time is stale (a reused pid).
 */
const classifyStateServiceLock = (
  port: StateServiceEdgePort,
  path: string,
): StateServiceLockLiveness => {
  const record = readStateServiceLock(port, path);
  if (record === undefined) return { state: "absent" };
  if (!port.isProcessAlive(record.pid)) return { state: "stale", record };
  if (port.processStartTimeMs === undefined) {
    return { state: "live", record, identified: false };
  }
  const observed = port.processStartTimeMs(record.pid);
  if (observed === undefined) return { state: "live", record, identified: false };
  if (observed !== record.processStartMs) return { state: "stale", record };
  return { state: "live", record, identified: true };
};

/**
 * Acquire the single-instance lock. A live identified or unidentified holder is
 * refused (state "held"); a stale holder (dead pid or a reused pid under
 * another start time) or unparseable debris is removed and replaced. A lost
 * race on the exclusive create re-reads the winner and reports it as held.
 */
export const acquireStateServiceLock = (
  port: StateServiceEdgePort,
  path: string,
  record: StateServiceLockRecord,
): StateServiceLockOutcome => {
  const existing = classifyStateServiceLock(port, path);
  if (existing.state === "live") {
    return { state: "held", holder: existing.record };
  }
  if (port.exists(path)) port.remove(path);
  if (port.tryCreate(path, encodeStateServiceLock(record))) {
    return { state: "acquired", record };
  }
  const winner = readStateServiceLock(port, path);
  return { state: "held", holder: winner ?? record };
};

/** Release the lock only when `token` still owns it; true when it was removed. */
export const releaseStateServiceLock = (
  port: StateServiceEdgePort,
  path: string,
  token: string,
): boolean => {
  const existing = readStateServiceLock(port, path);
  if (existing === undefined || existing.token !== token) return false;
  port.remove(path);
  return true;
};

/** The liveness-only read the composition uses to decide service availability. */
export const stateServiceLockLive = (
  port: StateServiceEdgePort,
  path: string,
): StateServiceLockRecord | undefined => {
  const current = classifyStateServiceLock(port, path);
  return current.state === "live" ? current.record : undefined;
};

/** A refused liveness probe: the lock says live but its owner is gone. */
export type StateServiceAvailability = {
  readonly live: boolean;
  readonly record?: StateServiceLockRecord;
  /** Present when live: false when the edge cannot observe the process start time. */
  readonly identified?: boolean;
};

/** Whether a live lock holder exists (no socket probe: liveness only). */
export const stateServiceAvailability = (
  port: StateServiceEdgePort,
  path: string,
): StateServiceAvailability => {
  const current = classifyStateServiceLock(port, path);
  return current.state === "live"
    ? { live: true, record: current.record, identified: current.identified }
    : { live: false };
};
