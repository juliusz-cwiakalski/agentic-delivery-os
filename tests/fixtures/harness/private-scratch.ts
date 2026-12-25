/**
 * Shared read-only immutable fixture inputs and private per-mutation scratch.
 *
 * Immutable fixture inputs are materialised once per key under a shared temp
 * root, sealed read-only, and copied into a fresh `mkdtemp` private scratch
 * directory for every mutation. Scratch cleanup removes only the directory it
 * owns. A tree digest proves a shared input's bytes stayed unchanged. A
 * consuming test suite calls `disposeImmutableInputs()` from its `afterAll`
 * hook so the shared root is removed deterministically under `bun test`; the
 * process exit hook remains a fallback for non-test runtimes.
 */
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";

const REPO_ROOT = process.cwd();
const PRIVATE_SCRATCH_BASE = join(REPO_ROOT, "tmp/tmpdir/gh663-private-scratch");
const IMMUTABLE_INPUT_BASE = join(REPO_ROOT, "tmp/tmpdir/gh663-shared-inputs");

export type PrivateScratch = {
  readonly label: string;
  readonly root: string;
  readonly dispose: () => void;
};

export type ImmutableInput = {
  readonly digest: string;
  readonly key: string;
  readonly root: string;
};

const privateScratches = new Map<string, PrivateScratch>();
const immutableInputs = new Map<string, ImmutableInput>();
let sharedInputRoot: string | undefined;
let sharedExitHookInstalled = false;

const sanitizeKey = (key: string): string => {
  const prefix = key
    .replace(/[^A-Za-z0-9._-]+/gu, "_")
    .replace(/^_+|_+$/gu, "")
    .slice(0, 48);
  const suffix = createHash("sha256").update(key).digest("hex").slice(0, 12);
  return `${prefix.length > 0 ? prefix : "input"}-${suffix}`;
};

const copyTreeVerbatim = (source: string, target: string): void => {
  const info = lstatSync(source);
  if (info.isSymbolicLink()) {
    symlinkSync(readlinkSync(source), target);
    return;
  }
  if (info.isDirectory()) {
    mkdirSync(target, { recursive: true, mode: 0o755 });
    for (const entry of readdirSync(source)) {
      copyTreeVerbatim(join(source, entry), join(target, entry));
    }
    return;
  }
  if (info.isFile()) {
    copyFileSync(source, target);
  }
};

const makeTreeWritable = (root: string): void => {
  if (!existsSync(root)) return;
  const info = lstatSync(root);
  if (info.isSymbolicLink()) return;
  if (info.isDirectory()) {
    chmodSync(root, 0o755);
    for (const entry of readdirSync(root)) makeTreeWritable(join(root, entry));
    return;
  }
  if (info.isFile()) chmodSync(root, 0o644);
};

const sealTreeReadOnly = (root: string): void => {
  const info = lstatSync(root);
  if (info.isSymbolicLink()) return;
  if (info.isDirectory()) {
    for (const entry of readdirSync(root)) sealTreeReadOnly(join(root, entry));
    chmodSync(root, 0o555);
    return;
  }
  if (info.isFile()) chmodSync(root, 0o444);
};

export const treeDigest = (root: string): string => {
  const hash = createHash("sha256");
  const visit = (relativePath: string): void => {
    const absolute = join(root, relativePath);
    const info = lstatSync(absolute);
    if (info.isSymbolicLink()) {
      hash.update(`L\0${relativePath}\0${readlinkSync(absolute)}\n`);
      return;
    }
    if (info.isDirectory()) {
      hash.update(`D\0${relativePath}\n`);
      for (const entry of readdirSync(absolute).sort()) {
        visit(relativePath.length === 0 ? entry : `${relativePath}/${entry}`);
      }
      return;
    }
    if (info.isFile()) {
      hash.update(`F\0${relativePath}\0`);
      hash.update(readFileSync(absolute));
      hash.update("\n");
    }
  };
  visit("");
  return hash.digest("hex");
};

export const createPrivateScratch = (label: string): PrivateScratch => {
  mkdirSync(PRIVATE_SCRATCH_BASE, { recursive: true, mode: 0o700 });
  const root = mkdtempSync(join(PRIVATE_SCRATCH_BASE, `${sanitizeKey(label)}-`));
  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    privateScratches.delete(root);
    makeTreeWritable(root);
    rmSync(root, { recursive: true, force: true });
  };
  const scratch: PrivateScratch = { label, root, dispose };
  privateScratches.set(root, scratch);
  return scratch;
};

export const disposePrivateScratch = (root: string): boolean => {
  const scratch = privateScratches.get(root);
  if (scratch === undefined) return false;
  scratch.dispose();
  return true;
};

export const withPrivateScratch = <T>(label: string, body: (scratch: PrivateScratch) => T): T => {
  const scratch = createPrivateScratch(label);
  try {
    return body(scratch);
  } finally {
    scratch.dispose();
  }
};

const ensureSharedRoot = (): string => {
  if (sharedInputRoot === undefined) {
    mkdirSync(IMMUTABLE_INPUT_BASE, { recursive: true, mode: 0o700 });
    sharedInputRoot = mkdtempSync(join(IMMUTABLE_INPUT_BASE, "shared-"));
  }
  if (!sharedExitHookInstalled) {
    sharedExitHookInstalled = true;
    process.once("exit", () => {
      try {
        disposeImmutableInputs();
      } catch {
        // The process is exiting; best-effort cleanup only.
      }
    });
  }
  return sharedInputRoot;
};

export const immutableInput = (
  key: string,
  materialize: (root: string) => void,
): ImmutableInput => {
  const cached = immutableInputs.get(key);
  if (cached !== undefined) return cached;
  const root = join(ensureSharedRoot(), sanitizeKey(key));
  mkdirSync(root, { recursive: true, mode: 0o700 });
  materialize(root);
  sealTreeReadOnly(root);
  const input: ImmutableInput = { digest: treeDigest(root), key, root };
  immutableInputs.set(key, input);
  return input;
};

export const immutableInputDigest = (root: string): string => treeDigest(root);

export const assertImmutableInputUnchanged = (input: ImmutableInput): void => {
  const current = treeDigest(input.root);
  if (current !== input.digest) {
    throw new Error(`immutable shared input ${input.key} was modified (${current})`);
  }
};

export const copyImmutableToScratch = (input: ImmutableInput, scratch: PrivateScratch): void => {
  for (const entry of readdirSync(input.root)) {
    copyTreeVerbatim(join(input.root, entry), join(scratch.root, entry));
  }
  makeTreeWritable(scratch.root);
  assertImmutableInputUnchanged(input);
};

export const disposeImmutableInputs = (): void => {
  immutableInputs.clear();
  if (sharedInputRoot !== undefined) {
    const root = sharedInputRoot;
    sharedInputRoot = undefined;
    makeTreeWritable(root);
    rmSync(root, { recursive: true, force: true });
  }
};
