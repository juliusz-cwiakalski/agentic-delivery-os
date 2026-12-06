/**
 * The contract file store (GH-435 F-7; AC-F7-1, AC-F7-4).
 *
 * The adapter owns the filesystem: it resolves the unique change folder, reads
 * the stored contract, writes canonical bytes through a same-directory temporary
 * and a rename (the only visibility step), restores the previous bytes on a late
 * refusal, and lists the folder so the write path can refuse an earlier-shape
 * file. It parses nothing: the edge injects the YAML port and the domain
 * validates and emits.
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
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname } from "node:path";
import type { ChangeStoreLocation, ContractFileStore } from "@delivery-os/core/contracts";
import { CONTRACT_FILE_SUFFIX } from "@delivery-os/core/contracts";
import { resolveChangeFolder } from "./change-folder.js";

/** The construction input; every root and committed-blob reader is injected. */
export type ContractFileStoreOptions = {
  readonly changesDirectory: string;
  /** Reads the committed blob for a repository-relative path, when available. */
  readonly committedBlob?: (path: string) => string | undefined;
  readonly exists?: (path: string) => boolean;
  readonly readText?: (path: string) => string;
  readonly listDirectory?: (path: string) => readonly string[];
};

const defaultExists = (path: string): boolean => existsSync(path);
const defaultReadText = (path: string): string => readFileSync(path, "utf8");
const defaultListDirectory = (path: string): readonly string[] =>
  existsSync(path) ? readdirSync(path) : [];

const absolute = (path: string): string =>
  path.startsWith("/") ? path : `${process.cwd().replace(/\/+$/u, "")}/${path}`;

/** The contract file name for one change ref. */
export const contractFileName = (changeRef: string): string =>
  `chg-${changeRef}${CONTRACT_FILE_SUFFIX}`;

/**
 * Build the contract-store port over the changes directory.
 *
 * A same-directory temporary plus `rename` is the only visibility step, so an
 * interrupted write never leaves a half-written canonical contract.
 */
export const createContractFileStore = (options: ContractFileStoreOptions): ContractFileStore => {
  const exists = options.exists ?? defaultExists;
  const readText = options.readText ?? defaultReadText;
  const listDirectory = options.listDirectory ?? defaultListDirectory;

  const resolve = (changeRef: string): ChangeStoreLocation => {
    const located = resolveChangeFolder({
      changeRef,
      changesDirectory: options.changesDirectory,
      fs: { exists, listDirectory },
    });
    if (!located.ok) return located;
    return {
      ok: true,
      folder: located.folder,
      file: `${located.folder}/${contractFileName(changeRef)}`,
    };
  };

  return {
    resolve,
    listFolder: (folder) => {
      try {
        return [...listDirectory(folder)].sort();
      } catch {
        return [];
      }
    },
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
