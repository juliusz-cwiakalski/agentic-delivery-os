/**
 * The committed-tree read port (GH-520 PH-02; API-2).
 *
 * One bounded `git ls-tree -r -z --full-tree <commit>` per request: fixed argv,
 * no shell, no network, no working-tree read and no recursive walk of the host
 * filesystem. The output is parsed as the committed entries and capped by
 * `PRODUCT_TREE_MAX_TREE_ENTRIES`; a git refusal, a timeout, an oversized tree
 * or a malformed record is a classified refusal, never a throw.
 */
import { execFile } from "node:child_process";
import {
  PRODUCT_TREE_MAX_PATH_CHARS,
  PRODUCT_TREE_MAX_TREE_ENTRIES,
  type ProductTreeEntry,
  type TreeReadPort,
  type TreeReadRequest,
  type TreeReadResult,
} from "@delivery-os/core/contracts";
import type { GitChildRunner } from "./index.js";

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const SAFE_COMMIT = /^[0-9a-f]{7,64}$/u;

/** Construction input for the tree read port. */
export type GitTreeReadPortOptions = {
  readonly timeoutMs?: number;
  readonly cwd?: string;
  readonly childRunner?: GitChildRunner;
};

const execFileRunner: GitChildRunner = (file, args, options) =>
  new Promise((resolve) => {
    execFile(
      file,
      [...args],
      {
        timeout: options.timeout,
        killSignal: options.killSignal,
        encoding: "utf8",
        maxBuffer: options.maxBuffer ?? MAX_BUFFER_BYTES,
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      },
      (error, stdout, stderr) => {
        const status =
          error === null
            ? 0
            : typeof (error as { readonly code?: unknown }).code === "number"
              ? (error as { readonly code: number }).code
              : 1;
        resolve({
          stdout,
          stderr,
          status,
          timedOut: error !== null && (error as { readonly killed?: boolean }).killed === true,
        });
      },
    );
  });

const refusal = (
  code: Extract<TreeReadResult, { readonly ok: false }>["code"],
  detail: string,
): TreeReadResult => ({ ok: false, code, detail });

/** Parse one NUL-framed `ls-tree` record: `<mode> SP <type> SP <sha> TAB <path>`. */
const parseRecord = (record: string): ProductTreeEntry | undefined => {
  const tab = record.indexOf("\t");
  if (tab <= 0) return undefined;
  const header = record.slice(0, tab);
  const path = record.slice(tab + 1);
  const fields = header.split(" ");
  if (fields.length !== 3) return undefined;
  const [mode, type, blobSha] = fields;
  if (mode === undefined || type === undefined || blobSha === undefined) return undefined;
  if (mode.length === 0 || type.length === 0 || !/^[0-9a-f]{7,64}$/u.test(blobSha))
    return undefined;
  if (path.length === 0 || path.length > PRODUCT_TREE_MAX_PATH_CHARS) return undefined;
  return { path, mode, type, blobSha };
};

/** The one bounded read: argv is fixed and carries only the requested commit. */
const readTreeWith = async (
  runner: GitChildRunner,
  request: TreeReadRequest,
  options: { readonly timeoutMs: number; readonly cwd?: string },
): Promise<TreeReadResult> => {
  if (!SAFE_COMMIT.test(request.commitSha)) {
    return refusal("tree.invalid-commit", `"${request.commitSha}" is not a commit sha`);
  }
  const result = await runner("git", ["ls-tree", "-r", "-z", "--full-tree", request.commitSha], {
    timeout: options.timeoutMs,
    killSignal: "SIGKILL",
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    maxBuffer: MAX_BUFFER_BYTES,
  });
  if (result.timedOut) {
    return refusal("tree.read-failed", "the committed-tree read timed out");
  }
  if (result.status !== 0) {
    return refusal(
      "tree.read-failed",
      result.stderr.trim().length > 0 ? result.stderr.trim() : `git exited ${result.status}`,
    );
  }
  const records = result.stdout.split("\0");
  if (records.at(-1) === "") records.pop();
  if (records.length > PRODUCT_TREE_MAX_TREE_ENTRIES) {
    return refusal(
      "tree.oversized",
      `the committed tree exceeds ${PRODUCT_TREE_MAX_TREE_ENTRIES} entries`,
    );
  }
  const entries: ProductTreeEntry[] = [];
  for (const record of records) {
    const entry = parseRecord(record);
    if (entry === undefined) {
      return refusal("tree.malformed", "a committed-tree record does not match the ls-tree shape");
    }
    entries.push(entry);
  }
  return { ok: true, entries, truncated: false };
};

/** Construct the confined tree read port; the child runner is injectable. */
export const createGitTreeReadPort = (options: GitTreeReadPortOptions = {}): TreeReadPort => {
  const runner = options.childRunner ?? execFileRunner;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return {
    readTree: (request) =>
      readTreeWith(runner, request, {
        timeoutMs,
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      }),
  };
};
