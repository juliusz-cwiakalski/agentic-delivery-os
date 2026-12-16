/**
 * `@delivery-os/adapters/file` commitlint probe (GH-227 F-3, GAP-4).
 *
 * Discovers the repository's commitlint configuration from the root and probes
 * the installed binary over an injected child runner. Absent configuration is
 * reported as `absent` so validation degrades to the deterministic checks only;
 * a configured repository whose probe fails reports the concrete lint errors.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  CommitlintOutcome,
  CommitlintPort,
  CommitMessageDraft,
} from "@delivery-os/core/contracts";

/** One bounded commitlint probe result. */
export type CommitlintProbeChildResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  /**
   * The spawn failure's own symbol (for example `ENOENT`), present only when
   * the child never executed; a lint rejection reports its output instead.
   */
  readonly spawnCode?: string;
  /** True when the child was killed by the configured probe timeout. */
  readonly timedOut?: boolean;
  /** True when the child was killed (timeout mapping accepts either signal). */
  readonly killed?: boolean;
};

/** The injectable child seam (production default: `execFile`). */
export type CommitlintProbeRunner = (
  file: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly timeout: number },
) => Promise<CommitlintProbeChildResult>;

/** The probe construction input. */
export type CommitlintProbeOptions = {
  readonly cwd: string;
  readonly timeoutMs?: number;
  readonly runner?: CommitlintProbeRunner;
  readonly configFiles?: readonly string[];
};

/** The configuration files the discovery admits, in deterministic order. */
export const COMMITLINT_CONFIG_FILES: readonly string[] = [
  ".commitlintrc",
  ".commitlintrc.json",
  ".commitlintrc.yaml",
  ".commitlintrc.yml",
  ".commitlintrc.js",
  ".commitlintrc.cjs",
  ".commitlintrc.mjs",
  "commitlint.config.js",
  "commitlint.config.cjs",
  "commitlint.config.mjs",
  "commitlint.config.ts",
];

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * The production child mapping (VFACT-02, API-03), module-local: the file
 * reaches it through `createCommitlintProbe` and the exported alias below.
 *
 * A spawn that never executes carries a string code (`ENOENT` and its family)
 * and no output; that code is kept on the result so the probe can name the
 * cause rather than report a rejection the binary never produced. A numeric
 * code is the child's own exit status and stays a lint verdict.
 */
const execFileRunner: CommitlintProbeRunner = (file, args, options) =>
  new Promise((resolve) => {
    execFile(
      file,
      [...args],
      { cwd: options.cwd, timeout: options.timeout, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ stdout, stderr, status: 0 });
          return;
        }
        const code = (error as { readonly code?: unknown }).code;
        const spawnCode = typeof code === "string" ? code : undefined;
        const signal = (error as { readonly signal?: unknown }).signal;
        const killed =
          (error as { readonly killed?: unknown }).killed === true ||
          (typeof signal === "string" && signal.length > 0);
        const timedOut =
          (error as { readonly timedOut?: unknown }).timedOut === true ||
          killed ||
          spawnCode === "ETIMEDOUT";
        resolve({
          stdout,
          stderr,
          status: typeof code === "number" ? code : 1,
          ...(spawnCode === undefined ? {} : { spawnCode }),
          ...(timedOut ? { timedOut: true } : {}),
          ...(killed ? { killed: true } : {}),
        });
      },
    );
  });

/** The exported production child mapping (API-03). */
export const commitlintExecFileRunner: CommitlintProbeRunner = execFileRunner;

/**
 * The binary the probe runs (API-03): the repository-local install when it is
 * present under `<cwd>/node_modules/.bin`, the bare name otherwise.
 */
const commitlintBinary = (cwd: string): string => {
  const local = join(cwd, "node_modules", ".bin", "commitlint");
  return existsSync(local) ? local : "commitlint";
};

const packageJsonHasCommitlint = (cwd: string): boolean => {
  const path = join(cwd, "package.json");
  if (!existsSync(path)) return false;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { readonly commitlint?: unknown };
    return parsed.commitlint !== undefined;
  } catch {
    return false;
  }
};

/** Whether the repository configures commitlint at its root. */
export const hasCommitlintConfig = (
  cwd: string,
  configFiles: readonly string[] = COMMITLINT_CONFIG_FILES,
): boolean =>
  configFiles.some((file) => existsSync(join(cwd, file))) || packageJsonHasCommitlint(cwd);

const errorsOf = (value: string): readonly string[] =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 20);

/** The named execution failure (API-03): the cause, never a rejection sentence. */
const executionFailure = (detail: string): readonly string[] => [
  `commitlint could not be executed: ${detail}`,
];

/** Build the commitlint probe over an injected child runner. */
export const createCommitlintProbe = (options: CommitlintProbeOptions): CommitlintPort => {
  const runner = options.runner ?? commitlintExecFileRunner;
  const present = hasCommitlintConfig(options.cwd, options.configFiles);
  return {
    check: async (message: CommitMessageDraft): Promise<CommitlintOutcome> => {
      if (!present) return { status: "absent", errors: [] };
      const root = mkdtempSync(join(tmpdir(), "commitlint-probe-"));
      const path = join(root, "message.txt");
      try {
        writeFileSync(
          path,
          message.body === undefined ? message.subject : `${message.subject}\n\n${message.body}`,
        );
        const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        const result = await runner(commitlintBinary(options.cwd), ["--edit", path], {
          cwd: options.cwd,
          timeout: timeoutMs,
        });
        if (
          result.timedOut === true ||
          result.killed === true ||
          result.spawnCode === "ETIMEDOUT"
        ) {
          return {
            status: "invalid",
            errors: executionFailure(`timeout after ${String(timeoutMs)} ms`),
          };
        }
        if (result.status === 0) return { status: "valid", errors: [] };
        if (result.spawnCode !== undefined) {
          return { status: "invalid", errors: executionFailure(result.spawnCode) };
        }
        const errors = [...errorsOf(result.stderr), ...errorsOf(result.stdout)];
        return {
          status: "invalid",
          errors: errors.length === 0 ? ["commitlint rejected the message"] : errors,
        };
      } catch (thrown: unknown) {
        const detail = thrown instanceof Error ? thrown.message : String(thrown);
        return { status: "invalid", errors: executionFailure(detail) };
      } finally {
        try {
          rmSync(root, { recursive: true, force: true });
        } catch {
          // Best effort: the probe file is disposable and never evidence.
        }
      }
    },
  };
};
