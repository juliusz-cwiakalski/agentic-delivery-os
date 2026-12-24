/**
 * The obligation run host adapter (GH-438 PH-04; AC-02, AC-09).
 *
 * The one place an obligation leg touches the filesystem and git: resolve the
 * merge base and candidate HEAD, materialize the merge-base tree by digest with
 * the change's test files added once, compute a deterministic tree digest, and
 * run the cited vector through the delivered confined command policy inside the
 * leg root. No shell is used for a cited command; git mirroring runs fixed-argv
 * `execFileSync` with no shell.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import type { HarnessSpawnRunner } from "@delivery-os/core/contracts";
import type {
  ObligationGitPort,
  ObligationMaterializedTree,
  ObligationPolicyDenial,
  ObligationPolicyInvocation,
  ObligationPolicyPort,
  ObligationPolicyRecord,
  ObligationPortFailure,
  ObligationRunTreePort,
} from "@delivery-os/core/contracts";
import {
  type CommandPolicyRunDecision,
  type CommandPolicyRunRequest,
  createCommandPolicyRunner,
} from "./command-policy-runner.js";

/** One fixed-argv git read result; non-zero is data. */
export type NodeGitResult = {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
};

/** The injectable git runner seam; production uses fixed-argv execFileSync. */
export type NodeGitRunner = (args: readonly string[], cwd: string) => NodeGitResult;

const defaultGitRunner: NodeGitRunner = (args, cwd) => {
  try {
    const stdout = execFileSync("git", [...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { ok: true, stdout, stderr: "", status: 0 };
  } catch (error) {
    const status =
      typeof (error as { readonly status?: unknown }).status === "number"
        ? (error as { readonly status: number }).status
        : 1;
    const stderr =
      typeof (error as { readonly stderr?: unknown }).stderr === "string"
        ? (error as { readonly stderr: string }).stderr
        : error instanceof Error
          ? error.message
          : "git failed";
    return { ok: false, stdout: "", stderr, status };
  }
};

const isInside = (root: string, path: string): boolean => {
  const normalRoot = resolve(root);
  const normalPath = resolve(path);
  return normalPath === normalRoot || normalPath.startsWith(`${normalRoot}${sep}`);
};

/** Whether a repository-relative path stays inside the worktree. */
export const isSafeObligationRelativePath = (path: string): boolean =>
  path.length > 0 &&
  !path.startsWith("/") &&
  !path.includes("\\") &&
  !path.split("/").includes("..");

const skippedDirectory = (name: string): boolean =>
  name === ".git" || name === "node_modules" || name === "dist" || name === "tmp";

/** The deterministic digest of one directory tree's file contents. */
export const obligationTreeDigest = (root: string): string => {
  const hash = createHash("sha256");
  const walk = (relative: string): void => {
    const directory = relative.length === 0 ? root : join(root, relative);
    let entries: string[];
    try {
      entries = readdirSync(directory).sort();
    } catch {
      return;
    }
    for (const name of entries) {
      const next = relative.length === 0 ? name : `${relative}/${name}`;
      const absolute = join(root, next);
      let stat: ReturnType<typeof statSync>;
      try {
        stat = statSync(absolute);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        if (skippedDirectory(name)) continue;
        walk(next);
      } else if (stat.isFile()) {
        hash.update(next, "utf8");
        hash.update("\u0000", "utf8");
        hash.update(readFileSync(absolute));
        hash.update("\u0000", "utf8");
      }
    }
  };
  walk("");
  return hash.digest("hex");
};

/** Build the node-backed git facts port over a checkout root. */
export const createNodeObligationGit = (options: {
  readonly root: string;
  readonly runGit?: NodeGitRunner;
}): ObligationGitPort => {
  const runGit = options.runGit ?? defaultGitRunner;
  return {
    headSha: () => {
      const result = runGit(["rev-parse", "HEAD"], options.root);
      const value = result.ok ? result.stdout.trim() : "";
      return value.length > 0 ? value : undefined;
    },
    mergeBase: (baseRef) => {
      const result = runGit(["merge-base", "HEAD", baseRef], options.root);
      const value = result.ok ? result.stdout.trim() : "";
      return value.length > 0 ? value : undefined;
    },
  };
};

/** Build the node-backed tree materialization port. */
export const createNodeObligationTree = (options: {
  readonly worktreeRoot: string;
  readonly tempRoot: string;
  readonly runGit?: NodeGitRunner;
}): ObligationRunTreePort => {
  const runGit = options.runGit ?? defaultGitRunner;
  return {
    candidate: (): ObligationMaterializedTree | ObligationPortFailure => ({
      ok: true,
      root: options.worktreeRoot,
      tree: obligationTreeDigest(options.worktreeRoot),
    }),
    materializeBase: ({
      mergeBase,
      testFiles,
    }): ObligationMaterializedTree | ObligationPortFailure => {
      let destination: string;
      try {
        mkdirSync(options.tempRoot, { recursive: true, mode: 0o700 });
        destination = join(
          options.tempRoot,
          `obligation-base-${mergeBase.slice(0, 12)}-${randomUUID().slice(0, 8)}`,
        );
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          detail: `the base tree temporary root could not be created (${error instanceof Error ? error.message : "unknown error"})`,
        };
      }
      const added = runGit(
        ["worktree", "add", "--detach", "--force", destination, mergeBase],
        options.worktreeRoot,
      );
      if (!added.ok) {
        rmSync(destination, { recursive: true, force: true });
        return {
          ok: false,
          code: "state.write.failed",
          detail: `the merge-base tree ${mergeBase} could not be materialized (${added.stderr.trim() || `git exit ${String(added.status)}`})`,
        };
      }
      try {
        for (const relative of testFiles) {
          if (!isSafeObligationRelativePath(relative)) continue;
          const source = join(options.worktreeRoot, relative);
          if (!existsSync(source)) continue;
          const target = join(destination, relative);
          if (!isInside(destination, target)) continue;
          mkdirSync(dirname(target), { recursive: true });
          cpSync(source, target);
        }
        return { ok: true, root: destination, tree: obligationTreeDigest(destination) };
      } catch (error) {
        runGit(["worktree", "remove", "--force", destination], options.worktreeRoot);
        rmSync(destination, { recursive: true, force: true });
        return {
          ok: false,
          code: "state.write.failed",
          detail: `the base tree test files could not be added (${error instanceof Error ? error.message : "unknown error"})`,
        };
      }
    },
    cleanup: (root) => {
      try {
        runGit(["worktree", "remove", "--force", root], options.worktreeRoot);
      } catch {
        // The copy below is the backstop.
      }
      rmSync(root, { recursive: true, force: true });
    },
  };
};

/** The resolver facts the obligation policy runner consumes. */
export type ObligationPolicyRunnerOptions = {
  /** The delivered pure policy decision, injected by the composition. */
  readonly decide: (request: CommandPolicyRunRequest) => CommandPolicyRunDecision;
  /** The delivered spawn seam; this adapter never imports one. */
  readonly spawn: HarnessSpawnRunner;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
};

/**
 * Build the obligation policy port over the delivered decision and spawn seam.
 *
 * The cited cwd resolves inside the declared leg root, so the base leg runs in
 * its materialized tree and the candidate leg in the candidate worktree. Every
 * policy fact is still decided by the delivered pure policy.
 */
export const createObligationPolicyRunner = (
  options: ObligationPolicyRunnerOptions,
): ObligationPolicyPort => ({
  run: async (invocation: ObligationPolicyInvocation) => {
    const worktreeRoot = invocation.worktreeRoot;
    const runner = createCommandPolicyRunner({
      decide: options.decide,
      environment: options.environment,
      spawn: (file, args, spawnOptions) => {
        const cwd = isInside(worktreeRoot, spawnOptions.cwd)
          ? spawnOptions.cwd
          : resolve(worktreeRoot, spawnOptions.cwd);
        if (!isInside(worktreeRoot, cwd)) {
          throw new Error("the command cwd resolves outside the leg tree");
        }
        return options.spawn(file, args, { ...spawnOptions, cwd });
      },
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
    const result = await runner.run({
      argv: invocation.argv,
      cwd: invocation.cwd,
      origin: invocation.origin,
      allowlist: invocation.allowlist,
      ...(invocation.timeoutMs === undefined ? {} : { timeoutMs: invocation.timeoutMs }),
      worktreeRoot,
    });
    const record: ObligationPolicyRecord = {
      outcome: result.record.outcome,
      ...(result.record.exitCode === undefined ? {} : { exitCode: result.record.exitCode }),
      result: result.record.result,
      decisionId: result.record.decisionId,
    };
    const denial: ObligationPolicyDenial | undefined =
      result.denial === undefined
        ? undefined
        : {
            code: result.denial.code,
            reason: result.denial.reason,
            detail: result.denial.detail,
            decisionId: result.denial.decisionId,
          };
    return {
      record,
      ...(denial === undefined ? {} : { denial }),
      ...(result.timedOut === undefined ? {} : { timedOut: result.timedOut }),
      ...(result.stdout === undefined ? {} : { stdout: result.stdout }),
      ...(result.stderr === undefined ? {} : { stderr: result.stderr }),
      ...(result.truncated === undefined ? {} : { truncated: result.truncated }),
    };
  },
});

/** The composition facts the node evidence sink uses; all values injected. */
export type NodeObligationEvidencePortOptions = {
  readonly vault: import("@delivery-os/core/contracts").EvidenceVaultStore;
  readonly repositoryId: string;
  readonly toolVersion: string;
  readonly branch?: string;
  readonly ref?: string;
};

/**
 * Build the node-backed obligation evidence sink over the host-level vault.
 *
 * The sink writes tool-observed test-execution evidence through the vault's
 * lock and content-hash identity; the repository identity and branch/ref
 * metadata stay metadata only, never part of the stable identity.
 */
export const createNodeObligationEvidencePort = (
  options: NodeObligationEvidencePortOptions,
): import("@delivery-os/core/contracts").ObligationEvidencePort => ({
  put: (request) => {
    const result = options.vault.put({
      context: {
        repositoryId: options.repositoryId,
        changeRef: request.changeRef,
        changeId: `${options.repositoryId}:${request.changeRef}`,
        ...(options.branch === undefined ? {} : { branch: options.branch }),
        ...(options.ref === undefined ? {} : { ref: options.ref }),
        commit: request.commit,
        tree: request.tree,
        environmentFingerprint: request.environmentFingerprint,
        attemptId: request.attemptId,
        nowMs: request.nowMs,
        nowIso: request.nowIso,
      },
      kind: request.kind,
      summary: request.summary,
      body: request.body,
      trustLevel: "tool-observed",
      producer: {
        role: "tool",
        command: request.command,
        toolVersion: options.toolVersion,
      },
    });
    if (!result.ok) {
      return { ok: false, code: result.code, detail: result.detail };
    }
    return {
      ok: true,
      ref: result.ref,
      ...(result.path === undefined ? {} : { path: result.path }),
    };
  },
});
