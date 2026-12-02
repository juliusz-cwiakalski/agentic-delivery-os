/**
 * The per-change write lock (GH-434 F-4, DEC-3; AC-F4-2, AC-F4-6).
 *
 * The lock lives under the host-local state area, never the change folder. The
 * bounded retry is 8 attempts at 25 ms through an injected sleeper, a busy lock
 * is the typed retryable refusal, and a lock older than the staleness window is
 * reported with its age for an explicit operator recovery — no live lock is
 * stolen.
 */
import {
  CHANGE_LOCK_MAX_ATTEMPTS,
  CHANGE_LOCK_RETRY_MS,
  CHANGE_LOCK_STALENESS_MS,
  type ChangeLockPort,
} from "#contracts";

export type { ChangeLockPort };

/** The input the acquisition consumes; every fact is injected. */
export type ChangeLockInput = {
  readonly changeRef: string;
  readonly path: string;
  readonly port: ChangeLockPort;
  readonly sleep: (milliseconds: number) => void;
  readonly maxAttempts?: number;
  readonly retryMs?: number;
  readonly stalenessMs?: number;
};

/** The acquisition outcome: a held lock or the typed retryable refusal. */
export type ChangeLockAcquisition =
  | { readonly ok: true; readonly path: string; readonly attempts: number }
  | {
      readonly ok: false;
      readonly code: "change.lock.busy";
      readonly path: string;
      readonly attempts: number;
      readonly retryable: true;
      readonly ageMs?: number;
      readonly overStale: boolean;
    };

/**
 * Acquire the per-change lock with the declared bounded retry.
 *
 * The loop attempts at most `maxAttempts` times and sleeps `retryMs` between
 * attempts through the injected sleeper, so the test controls every millisecond.
 */
export const acquireChangeLock = (input: ChangeLockInput): ChangeLockAcquisition => {
  const maxAttempts = input.maxAttempts ?? CHANGE_LOCK_MAX_ATTEMPTS;
  const retryMs = input.retryMs ?? CHANGE_LOCK_RETRY_MS;
  const stalenessMs = input.stalenessMs ?? CHANGE_LOCK_STALENESS_MS;
  let attempts = 0;
  while (attempts < maxAttempts) {
    attempts += 1;
    if (input.port.tryAcquire(input.path)) {
      return { ok: true, path: input.path, attempts };
    }
    if (attempts < maxAttempts) input.sleep(retryMs);
  }
  const ageMs = input.port.ageMs(input.path);
  return {
    ok: false,
    code: "change.lock.busy",
    path: input.path,
    attempts,
    retryable: true,
    ...(ageMs === undefined ? {} : { ageMs }),
    overStale: ageMs !== undefined && ageMs > stalenessMs,
  };
};

/** Release one held lock; a missing lock is already released. */
export const releaseChangeLock = (port: ChangeLockPort, path: string): void => {
  port.release(path);
};

/** The host-local lock file path for one change (never inside the change folder). */
export const changeLockPath = (stateRoot: string, changeRef: string): string =>
  `${stateRoot.replace(/\/+$/u, "")}/change-locks/${changeRef}.lock`;
