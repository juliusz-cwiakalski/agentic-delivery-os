/**
 * The mutation host adapter (GH-437 F-06; AC-09, DEC-09, OQ-04).
 *
 * The one place a mutation touches the filesystem and the process: copy the tree
 * to a temporary directory, apply the declared fault set inside the copy, run
 * the obligation's cited vector under the delivered command policy, and append
 * one host-local JSONL result under the configured state root. The source tree,
 * the contract and the capsule are never opened for writing.
 *
 * The policy decision is injected (`decideCommandPolicy` at composition) and the
 * spawn seam is the delivered `HarnessSpawnRunner`; this module imports no core
 * module other than the contracts subpath and never names a shell. A fault set
 * is resolved only under `.jaiship/mutation/` (OQ-04): a name is a plain name,
 * never a path.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import type { HarnessSpawnRunner } from "@delivery-os/core/contracts";
import {
  type MutationFaultSet,
  type MutationTreePort,
  OBLIGATION_FAULT_SET_DIRECTORY,
  OBLIGATION_FAULT_SET_EXTENSIONS,
  OBLIGATION_FAULT_SET_REFUSAL_CODE,
  OBLIGATION_MUTATION_RESULT_FILE,
  OBLIGATION_MUTATION_SCHEMA_ID,
  OBLIGATION_MUTATION_STORE_DIRECTORY,
  type ObligationMutationRecord,
  type ObligationPolicyDenial,
  type ObligationPolicyInvocation,
  type ObligationPolicyPort,
  type ObligationPolicyRecord,
} from "@delivery-os/core/contracts";
import {
  type CommandPolicyRunDecision,
  type CommandPolicyRunRequest,
  createCommandPolicyRunner,
} from "./command-policy-runner.js";

/** The typed failure the tree raises; the domain carries its code and detail. */
const mutationTreeError = (
  code: string,
  detail: string,
): Error & {
  readonly code: string;
  readonly detail: string;
} => {
  const error = new Error(detail) as Error & { readonly code: string; readonly detail: string };
  error.name = "MutationTreeError";
  (error as { code: string }).code = code;
  (error as { detail: string }).detail = detail;
  return error;
};

const isInside = (root: string, path: string): boolean => {
  const normalRoot = resolve(root);
  const normalPath = resolve(path);
  return normalPath === normalRoot || normalPath.startsWith(`${normalRoot}${sep}`);
};

/**
 * The node-backed tree port: copy the worktree into a fresh temporary
 * directory, apply every fault once inside the copy, and remove the copy.
 *
 * A fault whose `find` occurs zero times or several times is refused rather
 * than silently skipped or over-applied, so the declared fault set either
 * applies deterministically or the mutation does not run.
 */
const skippedDigestDirectory = (name: string): boolean =>
  name === ".git" || name === "node_modules" || name === "dist" || name === "tmp";

const mutationTreeDigest = (root: string): string => {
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
        if (skippedDigestDirectory(name)) continue;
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

const gitRead = (args: readonly string[], cwd: string): string | undefined => {
  try {
    return execFileSync("git", [...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30_000,
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
};

const gitShowBytes = (args: readonly string[], cwd: string): Buffer | undefined => {
  try {
    return execFileSync("git", [...args], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30_000,
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
};

const isSafeMutationPath = (path: string): boolean =>
  path.length > 0 &&
  !path.startsWith("/") &&
  !path.includes("\\") &&
  !path.split("/").includes("..");

const matchesDeclaredPath = (changed: string, declared: readonly string[]): boolean => {
  if (declared.length === 0)
    return !changed.startsWith("doc/changes/") && !changed.startsWith(".jaiship/");
  return declared.some((entry) => {
    const normalized = entry.replace(/^\.\//u, "").replace(/\/+$/u, "");
    if (normalized.endsWith("/**")) return changed.startsWith(normalized.slice(0, -2));
    if (normalized.endsWith("/")) return changed.startsWith(normalized);
    return changed === normalized || changed.startsWith(`${normalized}/`);
  });
};

export const createNodeMutationTree = (): MutationTreePort => ({
  copy: (sourceRoot, destinationRoot) => {
    if (!existsSync(sourceRoot)) {
      throw mutationTreeError(
        "state.write.failed",
        `the worktree ${sourceRoot} does not exist, so no tree can be copied`,
      );
    }
    mkdirSync(dirname(destinationRoot), { recursive: true, mode: 0o700 });
    rmSync(destinationRoot, { recursive: true, force: true });
    cpSync(sourceRoot, destinationRoot, { recursive: true });
  },
  apply: (destinationRoot, faultSet: MutationFaultSet) => {
    for (const fault of faultSet.mutations) {
      const file = resolve(destinationRoot, fault.path);
      if (!isInside(destinationRoot, file)) {
        throw mutationTreeError(
          OBLIGATION_FAULT_SET_REFUSAL_CODE,
          `the fault path ${fault.path} leaves the copy`,
        );
      }
      let text: string;
      try {
        text = readFileSync(file, "utf8");
      } catch {
        throw mutationTreeError(
          "change.ref.unresolved",
          `the fault set names ${fault.path}, which is not in the tree`,
        );
      }
      const occurrences = text.split(fault.find).length - 1;
      if (occurrences !== 1) {
        throw mutationTreeError(
          "change.schema.invalid",
          `the fault on ${fault.path} matches ${String(occurrences)} times; a fault matches exactly once`,
        );
      }
      try {
        writeFileSync(file, text.replace(fault.find, fault.replace), "utf8");
      } catch {
        throw mutationTreeError(
          "state.write.failed",
          `the fault on ${fault.path} could not be applied`,
        );
      }
    }
  },
  remove: (destinationRoot) => {
    rmSync(destinationRoot, { recursive: true, force: true });
  },
  digest: (root) => mutationTreeDigest(root),
  mergeBase: (sourceRoot, baseRef) => {
    const value = gitRead(["merge-base", "HEAD", baseRef], sourceRoot)?.trim() ?? "";
    return value.length > 0 ? value : undefined;
  },
  revertToBase: (destinationRoot, sourceRoot, input) => {
    if (!isSafeMutationPath(input.mergeBase) && !/^[A-Za-z0-9._/+-]+$/u.test(input.mergeBase)) {
      throw mutationTreeError("change.schema.invalid", "the merge base is not a revision name");
    }
    const changedText = gitRead(["diff", "--name-only", input.mergeBase, "HEAD", "--"], sourceRoot);
    if (changedText === undefined) {
      throw mutationTreeError(
        "state.write.failed",
        `the changed files against ${input.mergeBase} could not be read`,
      );
    }
    const changed = changedText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && isSafeMutationPath(line));
    const declared = input.paths.filter(isSafeMutationPath);
    const excluded = (input.excludePaths ?? []).filter(isSafeMutationPath);
    const selected = changed.filter(
      (path) =>
        matchesDeclaredPath(path, declared) &&
        (excluded.length === 0 || !matchesDeclaredPath(path, excluded)),
    );
    for (const relative of selected) {
      const target = resolve(destinationRoot, relative);
      if (!isInside(destinationRoot, target)) {
        throw mutationTreeError(
          OBLIGATION_FAULT_SET_REFUSAL_CODE,
          `the changed path ${relative} leaves the copy`,
        );
      }
      const bytes = gitShowBytes(["show", `${input.mergeBase}:${relative}`], sourceRoot);
      try {
        if (bytes === undefined) {
          rmSync(target, { force: true });
        } else {
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, bytes);
        }
      } catch (error) {
        throw mutationTreeError(
          "state.write.failed",
          `the changed path ${relative} could not be reverted (${error instanceof Error ? error.message : "unknown error"})`,
        );
      }
    }
  },
});

/** The one fault-set read outcome. */
export type MutationFaultSetRead =
  | { readonly ok: true; readonly faultSet: MutationFaultSet; readonly path: string }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The fault-set parser the composition injects (the pure domain's own). */
export type MutationFaultSetParser = (
  value: unknown,
  expectedName?: string,
) =>
  | { readonly ok: true; readonly faultSet: MutationFaultSet }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The plain-name rule; a path is never a fault-set name (OQ-04). */
const isFaultSetName = (name: string): boolean =>
  name.length > 0 &&
  name.length <= 64 &&
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(name) &&
  !name.includes("..");

/**
 * Read one fault set from `.jaiship/mutation/` only (OQ-04).
 *
 * A name that is a path, an absolute path or a `..` segment is refused with the
 * delivered `change.command.not-allowed` before any read. A name that resolves
 * to no declared file is `change.ref.unresolved`, and a document the injected
 * parser rejects keeps its own refusal.
 */
export const readMutationFaultSet = (input: {
  readonly root: string;
  readonly name: string;
  readonly parse: MutationFaultSetParser;
  readonly readFile?: (path: string) => string | undefined;
}): MutationFaultSetRead => {
  if (!isFaultSetName(input.name)) {
    return {
      ok: false,
      code: OBLIGATION_FAULT_SET_REFUSAL_CODE,
      detail: `the fault-set name ${input.name} is not a plain name under ${OBLIGATION_FAULT_SET_DIRECTORY}`,
    };
  }
  const readFile =
    input.readFile ??
    ((path: string): string | undefined => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return undefined;
      }
    });
  const directory = `${input.root.replace(/[\\/]+$/u, "")}/${OBLIGATION_FAULT_SET_DIRECTORY}`;
  for (const extension of OBLIGATION_FAULT_SET_EXTENSIONS) {
    const path = `${directory}/${input.name}.${extension}`;
    const text = readFile(path);
    if (text === undefined) continue;
    let value: unknown;
    try {
      value = extension === "json" ? JSON.parse(text) : parseYaml(text);
    } catch (error) {
      return {
        ok: false,
        code: "change.schema.invalid",
        detail: `${path} does not parse (${error instanceof Error ? error.message : "unknown error"})`,
      };
    }
    const parsed = input.parse(value, input.name);
    return parsed.ok
      ? { ok: true, faultSet: parsed.faultSet, path }
      : { ok: false, code: parsed.code, detail: parsed.detail };
  }
  return {
    ok: false,
    code: "change.ref.unresolved",
    detail: `no fault set ${input.name} is declared under ${OBLIGATION_FAULT_SET_DIRECTORY} (${OBLIGATION_FAULT_SET_EXTENSIONS.join(", ")})`,
  };
};

/** The resolver facts the mutation policy runner consumes. */
export type MutationPolicyRunnerOptions = {
  /** The delivered pure policy decision, injected by the composition. */
  readonly decide: (request: CommandPolicyRunRequest) => CommandPolicyRunDecision;
  /** The delivered spawn seam; this adapter never imports one. */
  readonly spawn: HarnessSpawnRunner;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly timeoutMs?: number;
};

/**
 * Build the mutation policy port over the delivered decision and spawn seam.
 *
 * The delivered runner resolves the cited cwd inside the declared worktree root,
 * but spawns with that normalized relative cwd. A mutation runs inside a copy, so
 * the spawn is wrapped to resolve its cwd against the copy root: the policy still
 * decides every fact, and the one change is where the allowed vector runs.
 */
export const createMutationPolicyRunner = (
  options: MutationPolicyRunnerOptions,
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
          throw mutationTreeError(
            OBLIGATION_FAULT_SET_REFUSAL_CODE,
            "the command cwd resolves outside the copy",
          );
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

/** The change-ref segment the store accepts; never a caller-supplied path. */
const CHANGE_REF_SEGMENT = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

/** The store's refusal identities. */
export type MutationStoreFailureCode = "state.root.missing" | "state.write.failed";

/** One append outcome: the path written, or the disclosed refusal. */
export type MutationStoreAppend =
  | { readonly ok: true; readonly path: string }
  | {
      readonly ok: false;
      readonly code: MutationStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** One read outcome: the well-formed records, or the disclosed refusal. */
export type MutationStoreRead =
  | {
      readonly ok: true;
      readonly path: string;
      readonly records: readonly ObligationMutationRecord[];
    }
  | {
      readonly ok: false;
      readonly code: MutationStoreFailureCode;
      readonly path: string;
      readonly detail: string;
    };

/** The host-local store seam the composition holds. */
export type MutationStore = {
  readonly path: string;
  readonly append: (record: ObligationMutationRecord) => MutationStoreAppend;
  readonly read: () => MutationStoreRead;
};

const rootIsDirectory = (root: string): boolean => {
  try {
    return existsSync(root) && statSync(root).isDirectory();
  } catch {
    return false;
  }
};

/** The one store path under a state root and a change ref (never committed). */
export const mutationStorePath = (stateRoot: string, changeRef: string): string => {
  const base = `${stateRoot.replace(/[\\/]+$/u, "")}/${OBLIGATION_MUTATION_STORE_DIRECTORY}`;
  return CHANGE_REF_SEGMENT.test(changeRef)
    ? `${base}/${changeRef}/${OBLIGATION_MUTATION_RESULT_FILE}`
    : `${base}/${OBLIGATION_MUTATION_RESULT_FILE}`;
};

/**
 * Open the host-local result store over one project state root.
 *
 * One JSONL line per mutation, never inside the committed change folder. A
 * missing state root refuses the append and a malformed line is skipped on read,
 * so one damaged record never hides the rest.
 */
export const createNodeMutationStore = (stateRoot: string, changeRef: string): MutationStore => {
  const path = mutationStorePath(stateRoot, changeRef);
  return {
    path,
    append: (record) => {
      if (!rootIsDirectory(stateRoot)) {
        return {
          ok: false,
          code: "state.root.missing",
          path,
          detail: `the project state root ${stateRoot} is missing`,
        };
      }
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        appendFileSync(path, `${JSON.stringify(record)}\n`, { encoding: "utf8", mode: 0o600 });
        return { ok: true, path };
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    read: () => {
      if (!rootIsDirectory(stateRoot)) {
        return {
          ok: false,
          code: "state.root.missing",
          path,
          detail: `the project state root ${stateRoot} is missing`,
        };
      }
      if (!existsSync(path)) return { ok: true, path, records: [] };
      try {
        const records = readFileSync(path, "utf8")
          .split("\n")
          .filter((line) => line.trim().length > 0)
          .flatMap((line) => {
            try {
              const value = JSON.parse(line) as unknown;
              return typeof value === "object" &&
                value !== null &&
                !Array.isArray(value) &&
                (value as { readonly schemaVersion?: unknown }).schemaVersion ===
                  OBLIGATION_MUTATION_SCHEMA_ID
                ? [value as ObligationMutationRecord]
                : [];
            } catch {
              return [];
            }
          });
        return { ok: true, path, records };
      } catch (error) {
        return {
          ok: false,
          code: "state.write.failed",
          path,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
};
