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

/**
 * Acquire the single-instance lock. A live holder is refused (state "held"); a
 * dead holder or unparseable debris is removed and replaced. A lost race on the
 * exclusive create re-reads the winner and reports it as held.
 */
export const acquireStateServiceLock = (
  port: StateServiceEdgePort,
  path: string,
  record: StateServiceLockRecord,
): StateServiceLockOutcome => {
  const existing = readStateServiceLock(port, path);
  if (existing !== undefined && port.isProcessAlive(existing.pid)) {
    return { state: "held", holder: existing };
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
  const record = readStateServiceLock(port, path);
  return record !== undefined && port.isProcessAlive(record.pid) ? record : undefined;
};

/** A refused liveness probe: the lock says live but its owner is gone. */
export type StateServiceAvailability = {
  readonly live: boolean;
  readonly record?: StateServiceLockRecord;
};

/** Whether a live lock holder exists (no socket probe: liveness only). */
export const stateServiceAvailability = (
  port: StateServiceEdgePort,
  path: string,
): StateServiceAvailability => {
  const record = stateServiceLockLive(port, path);
  return record === undefined ? { live: false } : { live: true, record };
};
