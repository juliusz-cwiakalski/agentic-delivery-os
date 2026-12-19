/**
 * The node file/process edge for the resident state service (GH-489 API-3,
 * DEC-02, DEC-03; AC-03, AC-04, AC-05, AC-11, AC-13).
 *
 * The only runtime surface of the state service: the one positioned append and
 * flush, the tail read, the atomic 0600 snapshot temp+rename, the append-only
 * telemetry and audit artifacts, the exclusive lock create and the process
 * liveness probe. It imports `@delivery-os/core/contracts` only, never a core
 * implementation module.
 */
import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import type { StateServiceEdgePort } from "@delivery-os/core/contracts";
import { createNodeProcessPort } from "../daemon/process.js";

const nodeProcessPort = createNodeProcessPort();

const ensureMode = (path: string, mode: number): void => {
  try {
    chmodSync(path, mode);
  } catch {
    // A mode that cannot be applied is reported by verifyPermissions elsewhere;
    // the write path never fabricates a permission success.
  }
};

const ensureParent = (path: string): void => {
  const cut = path.lastIndexOf("/");
  if (cut > 0) mkdirSync(path.slice(0, cut), { recursive: true, mode: 0o700 });
};

/** The production node edge over the injected file and process calls. */
export const createNodeServiceEdge = (): StateServiceEdgePort => ({
  exists: (path) => existsSync(path),
  readText: (path) => {
    try {
      return statSync(path).isFile() ? readFileSync(path, "utf8") : undefined;
    } catch {
      return undefined;
    }
  },
  byteSize: (path) => {
    try {
      return existsSync(path) ? statSync(path).size : 0;
    } catch {
      return 0;
    }
  },
  readFrom: (path, offset) => {
    if (!existsSync(path)) return new Uint8Array(0);
    const size = statSync(path).size;
    if (offset >= size) return new Uint8Array(0);
    const descriptor = openSync(path, "r");
    try {
      const length = size - offset;
      const buffer = Buffer.alloc(length);
      let read = 0;
      while (read < length) {
        const chunk = readSync(descriptor, buffer, read, length - read, offset + read);
        if (chunk <= 0) break;
        read += chunk;
      }
      return new Uint8Array(buffer.subarray(0, read));
    } finally {
      closeSync(descriptor);
    }
  },
  writeAt: (path, offset, bytes) => {
    ensureParent(path);
    const descriptor = openSync(path, existsSync(path) ? "r+" : "w+", 0o600);
    try {
      writeSync(descriptor, bytes, 0, bytes.length, offset);
    } finally {
      closeSync(descriptor);
    }
    ensureMode(path, 0o600);
  },
  sync: (path) => {
    if (!existsSync(path)) return;
    const descriptor = openSync(path, "r");
    try {
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
  },
  truncateTo: (path, length) => {
    if (existsSync(path)) truncateSync(path, length);
  },
  tryCreate: (path, text) => {
    let descriptor: number;
    try {
      ensureParent(path);
      descriptor = openSync(path, "wx", 0o600);
    } catch (error) {
      if ((error as { code?: string }).code === "EEXIST") return false;
      throw error;
    }
    try {
      writeSync(descriptor, text);
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
    ensureMode(path, 0o600);
    return true;
  },
  remove: (path) => rmSync(path, { force: true }),
  writeSnapshotAtomically: (path, text) => {
    ensureParent(path);
    const temporary = `${path}.tmp-${randomBytes(6).toString("hex")}`;
    writeFileSync(temporary, text, { mode: 0o600 });
    ensureMode(temporary, 0o600);
    const descriptor = openSync(temporary, "r");
    try {
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
    renameSync(temporary, path);
    ensureMode(path, 0o600);
  },
  appendLine: (path, line) => {
    ensureParent(path);
    const terminated = line.endsWith("\n") ? line : `${line}\n`;
    const descriptor = openSync(path, "a", 0o600);
    try {
      writeSync(descriptor, terminated);
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
    ensureMode(path, 0o600);
  },
  directoryMode: (path) => {
    try {
      return existsSync(path) ? statSync(path).mode & 0o777 : undefined;
    } catch {
      return undefined;
    }
  },
  ensurePrivateDirectory: (path) => {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    ensureMode(path, 0o700);
  },
  isProcessAlive: (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return (error as { code?: string }).code === "EPERM";
    }
  },
  processStartTimeMs: (pid) => nodeProcessPort.startTimeMs?.(pid),
  processId: () => process.pid,
  processStartMs: () => Math.max(0, Date.now() - Math.floor(process.uptime() * 1000)),
  signalProcess: (pid, signal) => {
    try {
      process.kill(pid, signal);
      return true;
    } catch {
      return false;
    }
  },
  waitForStopSignal: () =>
    new Promise<void>((resolve) => {
      const stop = (): void => {
        process.off("SIGTERM", stop);
        process.off("SIGINT", stop);
        resolve();
      };
      process.once("SIGTERM", stop);
      process.once("SIGINT", stop);
    }),
  now: () => Date.now(),
});
