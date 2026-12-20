/**
 * File-backed gate-battery slot adapter (GH-582 DEC-02).
 *
 * Numbered slot files under `<hostRoot>/gate-battery-slots/` are claimed by
 * exclusive create (`wx`, mode 0600) as the admission step. A short-lived
 * per-directory exclusive lock serializes stale reaping, claiming and releasing
 * across recorder processes, and a reserved holder record is published with an
 * atomic rename so a written holder is always complete and visible. Holder
 * records carry the lane change ref, process id and acquisition instant;
 * dead-pid holders and aged unparseable holders are reaped before admission and
 * release removes the claimed file.
 */
import {
  closeSync,
  linkSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import type {
  GateBatterySlotAcquisition,
  GateBatterySlotLease,
  GateBatterySlotPort,
} from "@delivery-os/core/contracts";

/** The slot directory segment under the resolved host root. */
export const GATE_BATTERY_SLOT_DIRECTORY = "gate-battery-slots" as const;

/** Construction facts for the file slot store. */
export type GateBatterySlotStoreOptions = {
  readonly hostRoot: string;
  readonly pid: number;
  readonly isAlive: (pid: number) => boolean;
};

type GateBatteryHolder = {
  readonly changeRef: string;
  readonly pid: number;
  readonly acquiredAt: string;
};

type GateBatteryLockRecord = {
  readonly pid: number;
  readonly token: string;
};

const SLOT_FILE_PATTERN = /^slot-\d+$/u;
const LOCK_FILE_NAME = ".lock" as const;
const LOCK_WAIT_TIMEOUT_MS = 30_000;
const LOCK_RETRY_MS = 2;
const LOCK_UNPARSEABLE_GRACE_MS = 5_000;
const UNPARSEABLE_HOLDER_GRACE_MS = 30_000;

const slotFileName = (ordinal: number): string => `slot-${String(ordinal).padStart(2, "0")}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasErrorCode = (error: unknown, code: string): boolean =>
  error instanceof Error && "code" in error && error.code === code;

const holderOf = (raw: string): GateBatteryHolder | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return undefined;
    if (
      typeof value.changeRef !== "string" ||
      typeof value.pid !== "number" ||
      typeof value.acquiredAt !== "string"
    ) {
      return undefined;
    }
    return { changeRef: value.changeRef, pid: value.pid, acquiredAt: value.acquiredAt };
  } catch {
    return undefined;
  }
};

const lockRecordOf = (raw: string): GateBatteryLockRecord | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return undefined;
    if (typeof value.pid !== "number" || typeof value.token !== "string") return undefined;
    return { pid: value.pid, token: value.token };
  } catch {
    return undefined;
  }
};

/** Build the numbered slot port over one resolved host root. */
export const createGateBatterySlotStore = (
  options: GateBatterySlotStoreOptions,
): GateBatterySlotPort => {
  const directory = join(options.hostRoot, GATE_BATTERY_SLOT_DIRECTORY);
  const slotPath = (ordinal: number): string => join(directory, slotFileName(ordinal));
  const lockPath = join(directory, LOCK_FILE_NAME);
  let tempCounter = 0;

  const nextTempPath = (prefix: string): string => {
    tempCounter += 1;
    return join(
      directory,
      `.${prefix}.${process.pid.toString(36)}.${options.pid.toString(36)}.${String(tempCounter)}.${Date.now().toString(36)}.tmp`,
    );
  };

  const readHolderFile = (path: string): GateBatteryHolder | "missing" | undefined => {
    try {
      const raw = readFileSync(path, "utf8");
      return holderOf(raw) ?? undefined;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return "missing";
      throw error;
    }
  };

  const fileAgeMs = (path: string): number | undefined => {
    try {
      return Date.now() - statSync(path).mtimeMs;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return undefined;
      throw error;
    }
  };

  const stealStaleLock = (observedRaw: string): void => {
    const quarantine = nextTempPath("stale-lock");
    try {
      renameSync(lockPath, quarantine);
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return;
      throw error;
    }
    let movedRaw: string | undefined;
    try {
      movedRaw = readFileSync(quarantine, "utf8");
    } catch {
      movedRaw = undefined;
    }
    if (movedRaw === observedRaw) {
      rmSync(quarantine, { force: true });
      return;
    }
    // The lock was replaced between read and rename; put the fresh lock back
    // unless another process already re-created the path.
    try {
      linkSync(quarantine, lockPath);
    } catch {
      // The path holds a newer lock; leave it in place.
    }
    rmSync(quarantine, { force: true });
  };

  const acquireDirectoryLock = (): string => {
    const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;
    for (;;) {
      tempCounter += 1;
      const token = `${options.pid.toString(36)}-${Date.now().toString(36)}-${String(tempCounter)}`;
      try {
        const descriptor = openSync(lockPath, "wx", 0o600);
        try {
          writeSync(
            descriptor,
            JSON.stringify({ pid: options.pid, token } satisfies GateBatteryLockRecord),
          );
        } catch (error) {
          rmSync(lockPath, { force: true });
          throw error;
        } finally {
          closeSync(descriptor);
        }
        return token;
      } catch (error) {
        if (!hasErrorCode(error, "EEXIST")) throw error;
      }
      let raw: string;
      try {
        raw = readFileSync(lockPath, "utf8");
      } catch (error) {
        if (hasErrorCode(error, "ENOENT")) continue;
        throw error;
      }
      const owner = lockRecordOf(raw);
      const stale =
        owner === undefined
          ? (fileAgeMs(lockPath) ?? 0) >= LOCK_UNPARSEABLE_GRACE_MS
          : !options.isAlive(owner.pid);
      if (stale) {
        stealStaleLock(raw);
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("timed out waiting for the gate-battery slot directory lock");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, LOCK_RETRY_MS);
    }
  };

  const releaseDirectoryLock = (token: string): void => {
    try {
      const raw = readFileSync(lockPath, "utf8");
      const owner = lockRecordOf(raw);
      if (owner === undefined || owner.token !== token) return;
      rmSync(lockPath, { force: true });
    } catch {
      // A missing or replaced lock file belongs to nobody; leave it.
    }
  };

  const publishHolder = (path: string, holder: GateBatteryHolder): void => {
    const temporary = nextTempPath("holder");
    const descriptor = openSync(temporary, "wx", 0o600);
    try {
      writeSync(descriptor, JSON.stringify(holder));
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    } finally {
      closeSync(descriptor);
    }
    try {
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  };

  const reapDeadHolders = (): void => {
    for (const name of readdirSync(directory)) {
      if (!SLOT_FILE_PATTERN.test(name)) continue;
      const path = join(directory, name);
      const holder = readHolderFile(path);
      if (holder === "missing") continue;
      if (holder === undefined) {
        const age = fileAgeMs(path);
        if (age !== undefined && age >= UNPARSEABLE_HOLDER_GRACE_MS) {
          rmSync(path, { force: true });
        }
        continue;
      }
      if (!options.isAlive(holder.pid)) rmSync(path, { force: true });
    }
  };

  const acquire = (input: {
    readonly changeRef: string;
    readonly limit: number;
  }): GateBatterySlotAcquisition => {
    let lockToken: string | undefined;
    try {
      mkdirSync(directory, { recursive: true });
      lockToken = acquireDirectoryLock();
      reapDeadHolders();
      const heldBy: string[] = [];
      for (let ordinal = 1; ordinal <= input.limit; ordinal += 1) {
        const path = slotPath(ordinal);
        let descriptor: number;
        try {
          descriptor = openSync(path, "wx", 0o600);
        } catch (error) {
          if (hasErrorCode(error, "EEXIST")) {
            const holder = readHolderFile(path);
            if (holder !== "missing" && holder !== undefined) heldBy.push(holder.changeRef);
            continue;
          }
          throw error;
        }
        try {
          closeSync(descriptor);
        } catch (error) {
          rmSync(path, { force: true });
          throw error;
        }
        try {
          const holder: GateBatteryHolder = {
            changeRef: input.changeRef,
            pid: options.pid,
            acquiredAt: new Date().toISOString(),
          };
          publishHolder(path, holder);
        } catch (error) {
          rmSync(path, { force: true });
          throw error;
        }
        return { ok: true, slot: slotFileName(ordinal), path, changeRef: input.changeRef };
      }
      return { ok: false, reason: "full", heldBy: [...new Set(heldBy)].sort() };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "the slot store failed";
      return { ok: false, reason: "unavailable", detail };
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  const release = (lease: GateBatterySlotLease): void => {
    let lockToken: string | undefined;
    try {
      lockToken = acquireDirectoryLock();
      const holder = readHolderFile(lease.path);
      if (holder !== "missing" && holder !== undefined && holder.changeRef !== lease.changeRef) {
        return;
      }
      rmSync(lease.path, { force: true });
    } catch {
      // Release stays best-effort; a stale live file is reaped after exit.
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  return { acquire, release };
};
