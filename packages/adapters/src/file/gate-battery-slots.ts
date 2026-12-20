/**
 * File-backed gate-battery slot adapter (GH-582 DEC-02).
 *
 * Numbered slot files under `<hostRoot>/gate-battery-slots/` are claimed by
 * exclusive create (`wx`, mode 0600) as the admission step. Holder records
 * carry the lane change ref, process id and acquisition instant; dead-pid
 * holders are reaped before admission and release removes the claimed file.
 */
import {
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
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

const SLOT_FILE_PATTERN = /^slot-\d+$/u;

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

/** Build the numbered slot port over one resolved host root. */
export const createGateBatterySlotStore = (
  options: GateBatterySlotStoreOptions,
): GateBatterySlotPort => {
  const directory = join(options.hostRoot, GATE_BATTERY_SLOT_DIRECTORY);
  const slotPath = (ordinal: number): string => join(directory, slotFileName(ordinal));

  const readHolderFile = (path: string): GateBatteryHolder | "missing" | undefined => {
    try {
      const raw = readFileSync(path, "utf8");
      return holderOf(raw) ?? undefined;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return "missing";
      throw error;
    }
  };

  const reapDeadHolders = (): void => {
    for (const name of readdirSync(directory)) {
      if (!SLOT_FILE_PATTERN.test(name)) continue;
      const path = join(directory, name);
      const holder = readHolderFile(path);
      if (holder === "missing" || holder === undefined) continue;
      if (!options.isAlive(holder.pid)) rmSync(path, { force: true });
    }
  };

  const acquire = (input: {
    readonly changeRef: string;
    readonly limit: number;
  }): GateBatterySlotAcquisition => {
    try {
      mkdirSync(directory, { recursive: true });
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
          const holder: GateBatteryHolder = {
            changeRef: input.changeRef,
            pid: options.pid,
            acquiredAt: new Date().toISOString(),
          };
          writeSync(descriptor, JSON.stringify(holder));
        } catch (error) {
          rmSync(path, { force: true });
          throw error;
        } finally {
          closeSync(descriptor);
        }
        return { ok: true, slot: slotFileName(ordinal), path, changeRef: input.changeRef };
      }
      return { ok: false, reason: "full", heldBy: [...new Set(heldBy)].sort() };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "the slot store failed";
      return { ok: false, reason: "unavailable", detail };
    }
  };

  const release = (lease: GateBatterySlotLease): void => {
    try {
      const holder = readHolderFile(lease.path);
      if (holder !== "missing" && holder !== undefined && holder.changeRef !== lease.changeRef) {
        return;
      }
      rmSync(lease.path, { force: true });
    } catch {
      // Release stays best-effort; a stale live file is reaped after exit.
    }
  };

  return { acquire, release };
};
