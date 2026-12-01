/**
 * The open-items file store (GH-434 F-1, F-4; AC-F1-1, AC-F1-4, AC-F4-1).
 *
 * The adapter owns the filesystem: it resolves the unique change folder, reads
 * the tool-written file, writes canonical bytes through a same-directory
 * temporary and a rename, restores the previous bytes on a late refusal, and
 * creates the host-local per-change lock. It parses nothing: the edge decodes
 * YAML and injects the decoder; the domain validates and emits.
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname } from "node:path";
import type {
  ChangeLockPort,
  ChangeStoreLocation,
  ChangeStorePort,
} from "@delivery-os/core/contracts";
import { CHANGE_OPEN_ITEMS_FILE_SUFFIX } from "@delivery-os/core/contracts";
import { resolveChangeFolder } from "./change-folder.js";

/** The construction input; every root and committed-blob reader is injected. */
export type ChangeOpenItemsStoreOptions = {
  readonly changesDirectory: string;
  /** Reads the committed blob for a repository-relative path, when available. */
  readonly committedBlob?: (path: string) => string | undefined;
  readonly exists?: (path: string) => boolean;
  readonly readText?: (path: string) => string;
};

const defaultExists = (path: string): boolean => existsSync(path);
const defaultReadText = (path: string): string => readFileSync(path, "utf8");

const absolute = (path: string): string =>
  path.startsWith("/") ? path : `${process.cwd().replace(/\/+$/u, "")}/${path}`;

/** The open-items file name for one change ref. */
export const openItemsFileName = (changeRef: string): string =>
  `chg-${changeRef}${CHANGE_OPEN_ITEMS_FILE_SUFFIX}`;

/**
 * Build the change-store port over the changes directory.
 *
 * A same-directory temporary plus `rename` is the only visibility step, so an
 * interrupted write never leaves a half-written canonical file.
 */
export const createChangeOpenItemsStore = (
  options: ChangeOpenItemsStoreOptions,
): ChangeStorePort => {
  const exists = options.exists ?? defaultExists;
  const readText = options.readText ?? defaultReadText;

  const resolve = (changeRef: string): ChangeStoreLocation => {
    const located = resolveChangeFolder({
      changeRef,
      changesDirectory: options.changesDirectory,
      fs: { exists, listDirectory: (path) => listDirectory(path) },
    });
    if (!located.ok) return located;
    return {
      ok: true,
      folder: located.folder,
      file: `${located.folder}/${openItemsFileName(changeRef)}`,
    };
  };

  return {
    resolve,
    read: (file) => {
      try {
        return readText(file);
      } catch {
        return undefined;
      }
    },
    committedBlob: (file) => options.committedBlob?.(file),
    writeAtomic: (file, bytes) => {
      const directory = dirname(absolute(file));
      mkdirSync(directory, { recursive: true });
      const temporary = `${file}.${process.pid.toString(36)}.tmp`;
      rmSync(temporary, { force: true });
      const descriptor = openSync(temporary, "wx", 0o600);
      try {
        writeSync(descriptor, bytes);
      } finally {
        closeSync(descriptor);
      }
      renameSync(temporary, file);
    },
    restore: (file, bytes) => {
      if (bytes === undefined) {
        rmSync(file, { force: true });
        return;
      }
      writeFileSync(file, bytes, "utf8");
    },
  };
};

/** The directory listing the resolver consumes; a missing month is empty. */
const listDirectory = (path: string): readonly string[] => {
  if (!existsSync(path)) return [];
  return readdirSync(path);
};

/** The host-local lock port: exclusive creation, age by mtime, explicit release. */
export const createChangeLockPort = (options: {
  readonly nowMs: () => number;
}): ChangeLockPort => ({
  tryAcquire: (path) => {
    const directory = dirname(path);
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
    const absolutePath = absolute(path);
    try {
      const descriptor = openSync(absolutePath, "wx", 0o600);
      closeSync(descriptor);
      return true;
    } catch {
      return false;
    }
  },
  ageMs: (path) => {
    try {
      return options.nowMs() - statSync(absolute(path)).mtimeMs;
    } catch {
      return undefined;
    }
  },
  release: (path) => {
    rmSync(absolute(path), { force: true });
  },
});

/** The default state root the lock lives under (never the change folder). */
export const changeLockStateRoot = (hostRoot: string): string =>
  `${hostRoot.replace(/\/+$/u, "")}/state`;

/** The lock path for one change under a host root. */
export const changeLockFilePath = (hostRoot: string, changeRef: string): string =>
  `${changeLockStateRoot(hostRoot)}/change-locks/${changeRef}.lock`;
