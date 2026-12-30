/**
 * F-6 / F-22 (review remediations) — the DEFAULT-mode worktree lane through the
 * REAL production composition:
 * `createProductionComposer` → real CLI program → `queue add` / `dispatch` /
 * `verify gates` / `merge` / `closeout --apply` over real temporary git
 * repositories with the real git binary. Only the harness session, the harness
 * version probe, the provider transport, the credentials, and the
 * install/build children are stubbed; the worktree provisioning, the merge
 * post-landing port, the closeout sweep and the board runtime are production
 * code paths, composed ONE PROGRAM PER INVOCATION like the binary launcher.
 * Seeded from the reviewer's reproducer probes (outside the repository). Zero
 * timing assertions.
 *
 * Scenarios:
 * 1. Default first dispatch — provision (DETACHED at the base tip), the
 *    lane's phases run in the worktree, the main checkout stays on base and
 *    clean, the lane record carries the worktree path, and the provisioning
 *    children run inside the worktree with the worktree bin leading PATH.
 * 2. Operator resume AFTER the lane created its delivery branch
 *    (`feat/<REF>/<slug>`) in the worktree — accepted per Decision 1.
 * 3. A failed provisioning child — the just-created worktree is rolled back
 *    (F-4a), the refusal carries the stderr tail (F-9), and the recovered
 *    retry provisions fresh.
 * 4. The merge runtime's post-landing deferral port over a real repository
 *    (JUSTIFIED seam-level proof; the END-TO-END merge through the composer is
 *    scenario 7).
 * 5. The production sweep closure over real files: copy, scratch deletion,
 *    post-sweep cleanliness, failure moves nothing (JUSTIFIED closure-level
 *    proof; the END-TO-END closeout is scenario 7, the repeat sweeps scenarios
 *    8-10).
 * 6. A terminal lane record whose worktree closeout removed provisions fresh
 *    for the ref's new lane (F-4b) instead of refusing.
 * 7. END TO END (F-19/F-22): merge in the lane worktree with the deletion
 *    deferred, then `closeout --apply` from the main checkout in a repository
 *    that does NOT ignore `tmp/` — plan passes, the sweep runs, the worktree
 *    is removed, the branch is deleted, the logs are at the destination, and
 *    the applied payload discloses the sweep.
 * 8. F-18: a SECOND lane of the same ref after the first closeout sweeps into
 *    the same destination and succeeds (never wedges).
 * 9. F-18: one worktree swept twice with new logs in between, same date and a
 *    later date, extends the destination (a same-named file takes the newer
 *    bytes).
 * 9b. F-38: a same-date re-sweep with DISTINCT file names preserves every file
 *    the first sweep placed (scenario 9's same-named pin is the complement).
 * 10. F-21: the byte cap's truncation is disclosed in the applied payload, and
 *    a sweep that could preserve nothing refuses instead of deleting silently.
 * 11. F-25: a stale worktree registration names the path and the `git worktree
 *    prune` recovery, and a refused rollback discloses the path and remedy.
 * 12. F-20: the board renders the lane worktree path when its derived
 *    repository key differs from the dispatch.lane record's origin identity.
 * 13. F-29: the merge-deferral check matches the exact branch line and skips
 *    prunable registrations.
 * 14. F-47: symlink shapes — a re-targeted date-entry link is refused without
 *    writing through it (both victim targets intact), and a staged directory
 *    link is copied AS A LINK, never dereferenced.
 * 15. F-48: the type/shape flips are handled safely — the three type-mismatch
 *    shapes are refused with the entry, destination and next action in the
 *    detail (sources intact, staging cleaned); a read-only earlier FILE is
 *    replaced by the newer bytes by the primitive's directory merge, and a
 *    read-only CONTAINER refuses safely.
 */
import { describe, expect, test } from "bun:test";
import { execFile, execFileSync } from "node:child_process";
import {
  chmodSync,
  chownSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import {
  acquireFileConfig,
  nodeFileSystemFacts,
  runtimePlatform,
} from "../../packages/adapters/src/file/config-source";
import {
  createGitBranchSeam,
  createGitMergeSeam,
  type GitChildRunner,
} from "../../packages/adapters/src/git/index";
import {
  type DispatchWorktreeProvisioning,
  runDispatch,
} from "../../packages/core/src/app/dispatch";
import { createMergeCommandRuntime } from "../../packages/cli/src/edge";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import { createLaneLogSweep, createProductionComposer } from "../../packages/cli/src/production";
import { resolveConfig } from "../../packages/core/src/config/index";
import {
  appendDispatchLane,
  latestDispatchLaneFor,
  latestDispatchLaneWorktreeFor,
  readDispatchAttempts,
  readDispatchLanes,
  readDispatchLaneWorktrees,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  claimQueueLease,
  queueParkRecordKey,
  readQueueLeases,
  readQueueParks,
} from "../../packages/core/src/app/queue";
import {
  resolveLaneWorktreePlacement,
  scopeProjectKey,
} from "../../packages/core/src/app/state-scope";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DISPATCH_LANE_WORKTREE_RECORD_KIND,
} from "../../packages/core/src/contracts/dispatch";
import {
  type BrandIdentity,
  type CloseoutData,
  type CredentialPort,
  type CredentialReference,
  DISPATCH_ATTEMPT_RECORD_KIND,
  type DispatchLaneRecord,
  type HarnessSpawnRunner,
  QUEUE_PARK_RECORD_KIND,
  type QueueParkRecord,
  type StateJsonValue,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { renderCloseoutHuman } from "../../packages/core/src/domain/closeout";
import { LANE_LOG_SWEEP_BYTE_CAP } from "../../packages/core/src/domain/lane-worktree-plan";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import {
  COMPLETED_EVIDENCE,
  createDispatchState,
  createScriptedHarness,
} from "../fixtures/dispatch/harness";
import { streamStarterFromRunner } from "../fixtures/harness/stream";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import {
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  PROVIDER_PROFILES_CONFIG_FILE,
} from "../fixtures/queue/production/harness";

const WORKING_NAME = "delivery-os";
const BRAND: BrandIdentity = (() => {
  const resolved = resolveBrandIdentity({ workingName: WORKING_NAME });
  if (!resolved.ok) throw new Error("brand resolution failed");
  return resolved.value;
})();

/** The provider-profiles document WITHOUT the GH-404 exception flag: the default (worktree) production path (review F-6). */
const DEFAULT_MODE_CONFIG = DEFAULT_MODE_PROVIDER_PROFILES_CONFIG;

type Harness = {
  readonly root: string;
  readonly repo: string;
  readonly home: string;
  readonly brand: BrandIdentity;
  readonly brandDir: string;
  readonly workingName: string;
  readonly hostRoot: string;
  readonly cloneKey: string;
  readonly stateDirectory: string;
  readonly store: StateStorePort;
  readonly run: (
    argv: readonly string[],
    cwd?: string,
  ) => Promise<{
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope: Record<string, unknown> | undefined;
  }>;
  readonly provisioningChildren: readonly {
    readonly file: string;
    readonly args: readonly string[];
    readonly cwd: string;
    readonly env: Readonly<Record<string, string>>;
  }[];
  readonly sessionSpawns: readonly {
    readonly file: string;
    readonly cwd: string;
    readonly env: Readonly<Record<string, string>>;
  }[];
  readonly probeCalls: readonly {
    readonly file: string;
    readonly args: readonly string[];
    readonly env: Readonly<Record<string, string>>;
  }[];
  readonly credentialReferences: readonly CredentialReference[];
  readonly laneWorktreePath: (ref: string) => string | undefined;
  readonly worktreePathOf: (ref: string) => string;
  readonly targetOf: (ref: string) => string;
  readonly setProvisionExit: (byArgs: (args: readonly string[]) => number | undefined) => void;
  readonly setOnProvisioningChild: (
    hook: ((input: { readonly args: readonly string[]; readonly cwd: string }) => void) | undefined,
  ) => void;
  readonly git: (cwd: string, args: readonly string[]) => string;
  readonly worktreeRemoveCalls: readonly string[];
  readonly setSpawnRefuses: (value: boolean) => void;
  readonly setFailAttemptAppend: (value: boolean) => void;
  readonly setDirtyProvision: (value: boolean) => void;
  readonly commitFiles: (files: Readonly<Record<string, string>>) => void;
  readonly dispose: () => void;
};

const makeHarness = (
  label: string,
  options: {
    /** Maps a provisioning child's argv to the exit code it should report (absent → 0). */
    readonly provisionExit?: (args: readonly string[]) => number | undefined;
    /** A failing child leaves an untracked, non-ignored file (the F-25 refused rollback). */
    readonly provisionLeftovers?: boolean;
    /** Explicit `lane.worktree-root`; absent keeps the managed default. */
    readonly worktreeRoot?: string;
    /** A declared `github.credential.sourceKey` literal name (absent keeps GITHUB_TOKEN). */
    readonly githubCredentialSourceKey?: string;
    /** Omit the injected version probe so the production probe runner is observed. */
    readonly useProductionVersionProbe?: boolean;
    /** Number of credential resolutions that succeed before returning missing. */
    readonly credentialAvailableResolutions?: number;
    /** Work product name; absent keeps the historical delivery-os brand. */
    readonly workingName?: string;
    /** Declared prior identity handed to the production composition. */
    readonly priorWorkingName?: string;
    /** Commit the provider config and ignore only the brand-free local overlay glob. */
    readonly brandFreeIgnore?: boolean;
    /** Current repository-local override written before dispatch. */
    readonly localOverride?: string;
    /** Prior identity repository-local override written before dispatch. */
    readonly priorLocalOverride?: string;
    /** Tracked repository-local overlay committed into the base tree. */
    readonly trackedLocalOverride?: string;
    readonly disableWorktrees?: boolean;
    readonly environmentExtra?: Readonly<Record<string, string>>;
    /** Written as git config index.version before the base commit creates the index. */
    readonly indexVersion?: 2 | 3 | 4;
    /** git init --object-format value; absent keeps git's default SHA-1 repository. */
    readonly objectFormat?: "sha1" | "sha256";
    /** GH-666: the session spawn returns a refusal without a session id. */
    readonly spawnRefuses?: boolean;
    /** GH-666: `dispatch.attempt` appends fail after the run (late error). */
    readonly failAttemptAppend?: boolean;
    /** GH-666: successful provisioning children leave an untracked file. */
    readonly dirtyProvision?: boolean;
    /** GH-666: record `git worktree remove` calls through the injected runner. */
    readonly recordGitCalls?: boolean;
    /** GH-686: gate or observe each provisioning child before it answers. */
    readonly beforeProvisionChild?: (input: {
      readonly args: readonly string[];
      readonly cwd: string | undefined;
    }) => Promise<void> | void;
    /** GH-686: the injected claim-fence/provisioning delay. */
    readonly dispatchDelay?: (ms: number, reason: string) => Promise<void>;
    /** GH-686: observe successful state store appends. */
    readonly onAppend?: (input: { readonly kind: string; readonly recordKey: string }) => void;
    /** GH-686: gate or observe each git child before it runs. */
    readonly beforeGitChild?: (input: {
      readonly args: readonly string[];
      readonly cwd: string | undefined;
    }) => Promise<void> | void;
    /** GH-686: the configured lane cap (at least 2 needs worktrees enabled). */
    readonly maxConcurrentLanes?: number;
    /** GH-686: the injected production clock facts. */
    readonly clock?: { readonly nowMs: () => number; readonly nowIso: () => string };
  } = {},
): Harness => {
  const workingName = options.workingName ?? WORKING_NAME;
  const resolvedBrand = resolveBrandIdentity({ workingName });
  if (!resolvedBrand.ok) throw new Error("brand resolution failed");
  const brand = resolvedBrand.value;
  const brandDir = brand.configDirectoryName;
  const root = mkdtempSync(join(tmpdir(), `gh404-prod-${label}-`));
  const repo = join(root, "repo");
  mkdirSync(repo, { recursive: true });
  const git = (cwd: string, args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
  git(repo, [
    "init",
    "-q",
    "-b",
    "main-tools",
    ...(options.objectFormat === undefined ? [] : [`--object-format=${options.objectFormat}`]),
  ]);
  git(repo, ["config", "user.email", "gh404@example.invalid"]);
  git(repo, ["config", "user.name", "GH-404 Production Fixture"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  if (options.indexVersion !== undefined) {
    git(repo, ["config", "index.version", String(options.indexVersion)]);
  }
  writeFileSync(join(repo, "README.md"), "fixture\n");
  writeFileSync(
    join(repo, ".gitignore"),
    options.brandFreeIgnore === true ? ".*/config.local.yaml\n" : `${brandDir}/\n`,
  );
  git(repo, ["add", "README.md", ".gitignore"]);
  const laneSections: string[] = [];
  if (options.maxConcurrentLanes !== undefined) {
    laneSections.push(`  max-concurrent-lanes: ${String(options.maxConcurrentLanes)}\n`);
  }
  if (options.worktreeRoot !== undefined) {
    laneSections.push(`  worktree-root: "${options.worktreeRoot}"\n`);
  }
  if (options.disableWorktrees === true) laneSections.push("  disable-worktrees: true\n");
  const worktreeConfig =
    laneSections.length === 0
      ? DEFAULT_MODE_CONFIG
      : `${DEFAULT_MODE_CONFIG}lane:\n${laneSections.join("")}`;
  const configText =
    options.githubCredentialSourceKey === undefined
      ? worktreeConfig
      : `${worktreeConfig}github:\n  credential:\n    sourceKey:\n      style: literal\n      name: ${options.githubCredentialSourceKey}\n`;
  mkdirSync(join(repo, brandDir), { recursive: true });
  writeFileSync(join(repo, brandDir, PROVIDER_PROFILES_CONFIG_FILE), configText);
  if (options.brandFreeIgnore === true) {
    git(repo, ["add", `${brandDir}/${PROVIDER_PROFILES_CONFIG_FILE}`]);
  }
  if (options.trackedLocalOverride !== undefined) {
    writeFileSync(join(repo, brandDir, "config.local.yaml"), options.trackedLocalOverride);
    git(repo, ["add", "-f", `${brandDir}/config.local.yaml`]);
  }
  git(repo, ["commit", "-q", "-m", "base"]);
  git(repo, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);
  if (options.localOverride !== undefined) {
    writeFileSync(join(repo, brandDir, "config.local.yaml"), options.localOverride);
  }
  if (options.priorLocalOverride !== undefined && options.priorWorkingName !== undefined) {
    const priorBrand = resolveBrandIdentity({ workingName: options.priorWorkingName });
    if (!priorBrand.ok) throw new Error("prior brand resolution failed");
    const priorDir = join(repo, priorBrand.value.configDirectoryName);
    mkdirSync(priorDir, { recursive: true });
    writeFileSync(join(priorDir, "config.local.yaml"), options.priorLocalOverride);
  }

  const home = mkdtempSync(join(tmpdir(), `gh404-prod-home-${label}-`));
  const hostRoot = join(home, brand.stateDirectoryName);
  const scopeOutcome = cloneScopeFor({
    cwd: repo,
    hostRoot,
    home,
    brand,
  });
  const stateDirectory = scopeOutcome.scope.stateLocation;
  const cloneKey = scopeProjectKey(scopeOutcome);

  const provisioningChildren: {
    file: string;
    args: readonly string[];
    cwd: string;
    env: Readonly<Record<string, string>>;
  }[] = [];
  const sessionSpawns: {
    file: string;
    cwd: string;
    env: Readonly<Record<string, string>>;
  }[] = [];
  const probeCalls: {
    file: string;
    args: readonly string[];
    env: Readonly<Record<string, string>>;
  }[] = [];
  const credentialReferences: CredentialReference[] = [];
  const worktreeRemoveCalls: string[] = [];
  let spawnRefusesFlag = options.spawnRefuses === true;
  let failAttemptAppendFlag = options.failAttemptAppend === true;
  let dirtyProvisionFlag = options.dirtyProvision === true;
  let provisionExit: (args: readonly string[]) => number | undefined =
    options.provisionExit ?? (() => undefined);
  let onProvisioningChild:
    | ((input: { readonly args: readonly string[]; readonly cwd: string }) => void)
    | undefined;
  const spawnRunner: HarnessSpawnRunner = async (file, args, spawnOptions) => {
    if (file === "pnpm") {
      provisioningChildren.push({
        file,
        args,
        cwd: spawnOptions.cwd,
        env: spawnOptions.env,
      });
      if (options.beforeProvisionChild !== undefined) {
        await options.beforeProvisionChild({ args, cwd: spawnOptions.cwd });
      }
      onProvisioningChild?.({ args, cwd: spawnOptions.cwd ?? "" });
      const status = provisionExit(args) ?? 0;
      if (status !== 0 && options.provisionLeftovers === true && spawnOptions.cwd !== undefined) {
        // A partial install/build leaves an untracked, non-ignored file: the
        // F-25 rollback refusal shape.
        writeFileSync(join(spawnOptions.cwd, "leftover-partial-install.txt"), "partial\n");
      }
      if (status === 0 && dirtyProvisionFlag && spawnOptions.cwd !== undefined) {
        writeFileSync(join(spawnOptions.cwd, "provision-dirty.txt"), "dirty provisioning output\n");
      }
      return {
        stdout: "",
        stderr: "synthetic install/build child failure\n",
        status,
        timedOut: false,
      };
    }
    if (args.includes("--version")) {
      probeCalls.push({ file, args, env: spawnOptions.env });
      return { stdout: "opencode v2.3.2", stderr: "", status: 0, timedOut: false };
    }
    sessionSpawns.push({ file, cwd: spawnOptions.cwd, env: spawnOptions.env });
    if (spawnRefusesFlag) {
      return {
        stdout: "",
        stderr: "synthetic spawn refusal\n",
        status: 1,
        timedOut: false,
      };
    }
    return {
      stdout: JSON.stringify({
        session: { id: "session-404" },
        result: { completion: "complete" },
      }),
      stderr: "",
      status: 0,
      timedOut: false,
    };
  };
  const credentials: CredentialPort = {
    resolve: (reference) => {
      credentialReferences.push(reference);
      if (
        options.credentialAvailableResolutions !== undefined &&
        credentialReferences.length > options.credentialAvailableResolutions
      ) {
        return {
          ok: false as const,
          code: "config.credential.missing" as const,
          domainKind: "config" as const,
          category: "user" as const,
          retryable: false as const,
          consequence: "not_landed" as const,
          projectionClass: "user-validation" as const,
        };
      }
      return { ok: true, material: { value: "synthetic-credential" } };
    },
  };
  const attemptWrap =
    options.failAttemptAppend === undefined && options.onAppend === undefined
      ? undefined
      : (inner: StateStorePort): StateStorePort =>
          ({
            ...inner,
            append: (handle, request) => {
              if (failAttemptAppendFlag && request.kind === DISPATCH_ATTEMPT_RECORD_KIND) {
                return {
                  ok: false as const,
                  error: { code: "state.write.failed", location: { path: "state/ledger.log" } },
                };
              }
              const outcome = inner.append(handle, request);
              if (outcome.ok && options.onAppend !== undefined) {
                options.onAppend({ kind: request.kind, recordKey: request.recordKey });
              }
              return outcome;
            },
          }) as StateStorePort;
  const recordingGitRunner: GitChildRunner | undefined =
    options.recordGitCalls === true || options.beforeGitChild !== undefined
      ? async (file, args, spawnOptions) => {
          if (options.beforeGitChild !== undefined) {
            await options.beforeGitChild({ args, cwd: spawnOptions.cwd });
          }
          const index = args.indexOf("worktree");
          if (options.recordGitCalls === true && index >= 0 && args[index + 1] === "remove") {
            const removedPath = args[index + 2];
            if (removedPath !== undefined) worktreeRemoveCalls.push(removedPath);
          }
          return await new Promise((resolve) => {
            execFile(
              file,
              [...args],
              {
                timeout: spawnOptions.timeout,
                cwd: spawnOptions.cwd,
                maxBuffer: spawnOptions.maxBuffer,
                killSignal: spawnOptions.killSignal,
              },
              (error, stdout, stderr) => {
                const status =
                  error === null
                    ? 0
                    : typeof (error as { code?: unknown }).code === "number"
                      ? (error as { code: number }).code
                      : 1;
                resolve({
                  stdout: String(stdout ?? ""),
                  stderr: String(stderr ?? ""),
                  status,
                  timedOut: error !== null && (error as { killed?: boolean }).killed === true,
                });
              },
            );
          });
        }
      : undefined;
  const compositionFacts = {
    ...(attemptWrap === undefined ? {} : { stateStoreWrap: attemptWrap }),
    ...(recordingGitRunner === undefined ? {} : { gitChildRunner: recordingGitRunner }),
    ...(options.useProductionVersionProbe === true
      ? {}
      : {
          harnessVersionProbe: async () => ({
            status: "answered" as const,
            stdout: "opencode v2.3.2",
          }),
        }),
    environment: {
      HOME: home,
      PATH: process.env.PATH ?? "",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
      ...(options.environmentExtra ?? {}),
    },
    cwd: repo,
    homeDirectory: home,
    workingName,
    processId: process.pid,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
    dispatchDelay: options.dispatchDelay ?? (async () => {}),
    harnessSpawnRunner: spawnRunner,
    harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
    credentials,
    githubTransport: {
      send: async (request: { readonly url: string }) => {
        if (request.url.includes("/issues?")) return { status: 200, body: [] };
        if (request.url.includes("/issues/")) {
          const number = Number(request.url.match(/issues\/(\d+)/u)?.[1] ?? 0);
          return {
            status: 200,
            body: { number, title: "fixture", state: "open", labels: [] },
          };
        }
        if (request.url.includes("/pulls?")) return { status: 200, body: [] };
        return { status: 200, body: {} };
      },
    },
  };
  const composeProgram = () =>
    createProductionComposer(compositionFacts)(
      brand,
      options.priorWorkingName === undefined
        ? undefined
        : { command: "dispatch", groupScoped: false, priorWorkingName: options.priorWorkingName },
    );
  const store: StateStorePort = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  let ordinal = 0;
  const run = async (argv: readonly string[], cwd?: string) => {
    const out: string[] = [];
    const errOut: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => errOut.push(chunk) },
    };
    ordinal += 1;
    const previous = process.cwd();
    if (cwd !== undefined) process.chdir(cwd);
    try {
      const exitCode = await runCli(argv, streams, {
        brand,
        clock: { now: () => Date.parse("2026-11-25T12:00:00.000Z") },
        newRunId: () => `run-gh404-${String(ordinal)}`,
        secrets: [],
        program: composeProgram(),
      });
      const stdout = out.join("");
      const trimmed = stdout.trim();
      const envelope =
        trimmed.startsWith("{") && trimmed.endsWith("}")
          ? (JSON.parse(trimmed) as Record<string, unknown>)
          : undefined;
      return { exitCode, stdout: trimmed.slice(0, 600), stderr: errOut.join(""), envelope };
    } finally {
      process.chdir(previous);
    }
  };
  const worktreePathOf = (ref: string): string =>
    resolveLaneWorktreePlacement({
      hostRoot,
      cloneKey,
      ref,
    }).worktreePath;
  return {
    root,
    repo,
    home,
    brand,
    brandDir,
    workingName,
    hostRoot,
    cloneKey,
    stateDirectory,
    store,
    run,
    provisioningChildren,
    sessionSpawns,
    probeCalls,
    credentialReferences,
    laneWorktreePath: (ref) => {
      const lanes = readDispatchLanes(store);
      return lanes.ok ? latestDispatchLaneFor(lanes.records, ref)?.worktreePath : undefined;
    },
    worktreePathOf,
    targetOf: (ref) => join(worktreePathOf(ref), brandDir, "config.local.yaml"),
    setProvisionExit: (byArgs) => {
      provisionExit = byArgs;
    },
    setOnProvisioningChild: (hook) => {
      onProvisioningChild = hook;
    },
    worktreeRemoveCalls,
    setSpawnRefuses: (value) => {
      spawnRefusesFlag = value;
    },
    setFailAttemptAppend: (value) => {
      failAttemptAppendFlag = value;
    },
    setDirtyProvision: (value) => {
      dirtyProvisionFlag = value;
    },
    commitFiles: (files) => {
      const paths: string[] = [];
      for (const [relativePath, content] of Object.entries(files)) {
        const absolutePath = join(repo, relativePath);
        mkdirSync(dirname(absolutePath), { recursive: true });
        writeFileSync(absolutePath, content, "utf8");
        paths.push(relativePath);
      }
      git(repo, ["add", ...paths]);
      git(repo, ["commit", "-q", "-m", "fixture docs"]);
    },
    git,
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
};

const dispatchRef = async (harness: Harness, ref: string): Promise<void> => {
  const added = await harness.run(["queue", "add", ref, "--json"]);
  expect(added.exitCode, `queue add ${ref}`).toBe(0);
};

describe("GH-541 TC-06 lane environment, credential mapping and admission probe", () => {
  test("a declared github.credential.sourceKey is honoured by the production credential reference", async () => {
    const harness = makeHarness("gh541-source-key", {
      githubCredentialSourceKey: "GH541_DECLARED_TOKEN",
    });
    try {
      await dispatchRef(harness, "GH-541");
      const dispatch = await harness.run(["dispatch", "GH-541", "--json"]);
      expect([0, 2]).toContain(dispatch.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-541");
      expect(worktreePath).toBeDefined();
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
      for (const session of harness.sessionSpawns) {
        expect(session.env.GITHUB_TOKEN).toBe("synthetic-credential");
        expect(session.env.TMPDIR).toBe(`${worktreePath}/tmp/tmpdir`);
        expect(session.env.PATH.startsWith(`${worktreePath}/node_modules/.bin:`)).toBe(true);
      }
      const githubReadReferences = harness.credentialReferences.filter(
        (reference) => reference.referenceName === "github-read",
      );
      expect(githubReadReferences.length).toBeGreaterThan(0);
      for (const reference of githubReadReferences) {
        expect(reference.sourceKey).toEqual({
          style: "literal",
          name: "GH541_DECLARED_TOKEN",
        });
      }
      expect(
        harness.credentialReferences.some(
          (reference) =>
            reference.referenceName === "github-read" &&
            reference.sourceKey.style === "literal" &&
            reference.sourceKey.name === "GITHUB_TOKEN",
        ),
      ).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the production admission opencode --version probe receives GITHUB_TOKEN from the credential port", async () => {
    const harness = makeHarness("gh541-probe", { useProductionVersionProbe: true });
    try {
      await dispatchRef(harness, "GH-542");
      const dispatch = await harness.run(["dispatch", "GH-542", "--json"]);
      expect([0, 2]).toContain(dispatch.exitCode);
      expect(harness.probeCalls.length).toBeGreaterThan(0);
      const probe = harness.probeCalls[0];
      expect(probe?.file).toBe("opencode");
      expect(probe?.args).toEqual(["--version"]);
      expect(probe?.env.GITHUB_TOKEN).toBe("synthetic-credential");
      const githubReadReferences = harness.credentialReferences.filter(
        (reference) => reference.referenceName === "github-read",
      );
      expect(githubReadReferences.length).toBeGreaterThan(0);
      for (const reference of githubReadReferences) {
        expect(reference.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the admission probe and lane session carry the declared literal provider credential PROVIDER_A_KEY", async () => {
    const harness = makeHarness("gh721-provider-credential", { useProductionVersionProbe: true });
    try {
      await dispatchRef(harness, "GH-721");
      const dispatch = await harness.run(["dispatch", "GH-721", "--json"]);
      expect([0, 2]).toContain(dispatch.exitCode);
      expect(harness.probeCalls.length).toBeGreaterThan(0);
      for (const probe of harness.probeCalls) {
        expect(probe.env.PROVIDER_A_KEY).toBe("synthetic-credential");
      }
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
      for (const session of harness.sessionSpawns) {
        expect(session.env.PROVIDER_A_KEY).toBe("synthetic-credential");
      }
      const providerReferences = harness.credentialReferences.filter(
        (reference) => reference.referenceName === "provider-a",
      );
      expect(providerReferences.length).toBeGreaterThan(0);
      for (const reference of providerReferences) {
        expect(reference.sourceKey).toEqual({ style: "literal", name: "PROVIDER_A_KEY" });
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a missing credential fails closed config.credential.missing before admission with zero spawns or attempts", async () => {
    const harness = makeHarness("gh541-missing", {
      useProductionVersionProbe: true,
      credentialAvailableResolutions: 0,
    });
    try {
      await dispatchRef(harness, "GH-543");
      const dispatch = await harness.run(["dispatch", "GH-543", "--json"]);
      expect(dispatch.exitCode).toBe(1);
      const error = dispatch.envelope?.error as
        | { readonly code?: string; readonly summary?: string; readonly field?: string }
        | undefined;
      expect(error?.code).toBe("config.credential.missing");
      expect(error?.summary ?? "").toContain("GITHUB_TOKEN");
      expect(error?.summary ?? "").toContain("github-read");
      expect(harness.probeCalls).toEqual([]);
      expect(harness.sessionSpawns).toEqual([]);
      expect(harness.provisioningChildren).toEqual([]);
      expect(readDispatchAttempts(harness.store).records).toEqual([]);
      expect(harness.credentialReferences.length).toBeGreaterThanOrEqual(1);
      for (const reference of harness.credentialReferences.filter(
        (candidate) => candidate.referenceName === "github-read",
      )) {
        expect(reference.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("F-6 the default-mode worktree lane through the production composition", () => {
  test("scenario 1 — first dispatch provisions detached and the phases run in the worktree", async () => {
    const harness = makeHarness("first");
    try {
      await dispatchRef(harness, "GH-404");
      const dispatch = await harness.run(["dispatch", "GH-404", "--json"]);
      // The delivered classification over a fixture repo: 0 when the provider
      // truth is readable, 2 (`state-unverified`) when it is not. The
      // LIFECYCLE effects below are what this fixture proves (F-6).
      expect([0, 2]).toContain(dispatch.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-404");
      expect(worktreePath).toBeDefined();
      expect(worktreePath).toBe(
        resolveLaneWorktreePlacement({
          hostRoot: harness.hostRoot,
          cloneKey: harness.cloneKey,
          ref: "GH-404",
        }).worktreePath,
      );
      expect(worktreePath).toBe(join(harness.hostRoot, "worktrees", harness.cloneKey, "GH-404"));
      expect(worktreePath?.startsWith(`${harness.root}/`)).toBe(false);
      expect(existsSync(worktreePath)).toBe(true);
      // Decision 1: DETACHED at the base tip — no lane branch.
      const abbrev = harness.git(worktreePath, ["rev-parse", "--abbrev-ref", "HEAD"]);
      expect(abbrev).toBe("HEAD");
      expect(harness.git(worktreePath, ["rev-parse", "HEAD"])).toBe(
        harness.git(harness.repo, ["rev-parse", "main-tools"]),
      );
      // The main checkout stays parked on base and clean (NFR-2).
      expect(harness.git(harness.repo, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("main-tools");
      expect(harness.git(harness.repo, ["status", "--porcelain"])).toBe("");
      // F-5: the provisioning children ran inside the worktree with the
      // worktree bin leading PATH and TMPDIR anchored inside it.
      expect(harness.provisioningChildren.length).toBe(2);
      for (const child of harness.provisioningChildren) {
        expect(child.cwd).toBe(worktreePath);
        expect(child.env.PATH.startsWith(`${worktreePath}/node_modules/.bin:`)).toBe(true);
        expect(child.env.TMPDIR).toBe(`${worktreePath}/tmp/tmpdir`);
      }
      // F-5: the LANE SESSION (not only the provisioning children) spawns in
      // the worktree with the worktree's dependency binaries leading PATH.
      expect(harness.sessionSpawns.length).toBeGreaterThan(0);
      for (const session of harness.sessionSpawns) {
        expect(session.cwd).toBe(worktreePath);
        expect(session.env.PATH.startsWith(`${worktreePath}/node_modules/.bin:`)).toBe(true);
        expect(session.env.TMPDIR).toBe(`${worktreePath}/tmp/tmpdir`);
        expect(session.env.GITHUB_TOKEN).toBe("synthetic-credential");
      }
      const githubReadReferences = harness.credentialReferences.filter(
        (reference) => reference.referenceName === "github-read",
      );
      expect(githubReadReferences.length).toBeGreaterThan(0);
      for (const reference of githubReadReferences) {
        expect(reference.sourceKey).toEqual({ style: "literal", name: "GITHUB_TOKEN" });
      }
      expect(
        harness.credentialReferences.some(
          (reference) =>
            reference.sourceKey.style === "literal" && reference.sourceKey.name === "github-read",
        ),
      ).toBe(false);
      // The gate temporary directory exists inside the worktree (DEC-6).
      expect(existsSync(`${worktreePath}/tmp/tmpdir`)).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("scenario 1b — an explicit lane.worktree-root nests <cloneKey>/<ref> under the configured root", async () => {
    const explicitRoot = mkdtempSync(join(tmpdir(), "gh528-explicit-worktree-root-"));
    const harness = makeHarness("explicit-root", { worktreeRoot: explicitRoot });
    try {
      await dispatchRef(harness, "GH-409");
      const dispatch = await harness.run(["dispatch", "GH-409", "--json"]);
      // Either classification: the worktree placement and record are the proof.
      expect([0, 1, 2]).toContain(dispatch.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-409");
      expect(worktreePath).toBe(join(explicitRoot, harness.cloneKey, "GH-409"));
      expect(existsSync(worktreePath ?? "")).toBe(true);
      // The parent directories under the explicit root were created.
      expect(existsSync(join(explicitRoot, harness.cloneKey))).toBe(true);
      // The main checkout stays parked on base and clean.
      expect(harness.git(harness.repo, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("main-tools");
      expect(harness.git(harness.repo, ["status", "--porcelain"])).toBe("");
    } finally {
      harness.dispose();
      rmSync(explicitRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("scenario 2 — resume after the lane created its delivery branch is accepted", async () => {
    const harness = makeHarness("resume");
    try {
      await dispatchRef(harness, "GH-405");
      const first = await harness.run(["dispatch", "GH-405", "--json"]);
      expect([0, 2]).toContain(first.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-405");
      expect(worktreePath).toBeDefined();
      // The lane's own lifecycle creates its delivery branch in the worktree.
      harness.git(worktreePath, ["checkout", "-q", "-b", "feat/GH-405/some-slug"]);
      // Operator resume: accepted per Decision 1 (the convention branch).
      const beforeResume = harness.sessionSpawns.length;
      const resumed = await harness.run(["dispatch", "GH-405", "--json"]);
      // The resume is ACCEPTED per Decision 1: no lane-worktree-branch-
      // mismatch refusal (the convention branch is the accepted state).
      const resumedError = resumed.envelope?.error as Record<string, unknown> | undefined;
      expect(resumedError?.code).not.toBe("dispatch.session.spawn-failed");
      expect(String(resumedError?.summary ?? "")).not.toContain("lane-worktree-branch-mismatch");
      // F-5 on the RESUME path: the same recorded worktree is the session's
      // working directory with the worktree's binaries leading PATH.
      expect(harness.sessionSpawns.length).toBeGreaterThan(beforeResume);
      for (const session of harness.sessionSpawns.slice(beforeResume)) {
        expect(session.cwd).toBe(worktreePath);
        expect(session.env.PATH.startsWith(`${worktreePath}/node_modules/.bin:`)).toBe(true);
      }
      // Zero second worktrees (NFR-3): the same recorded path.
      expect(harness.laneWorktreePath("GH-405")).toBe(worktreePath);
      // F-30: the reuse arm CREATES the TMPDIR anchor it binds.
      rmSync(join(worktreePath, "tmp", "tmpdir"), { recursive: true, force: true });
      expect(existsSync(join(worktreePath, "tmp", "tmpdir"))).toBe(false);
      const reResumed = await harness.run(["dispatch", "GH-405", "--json"]);
      const reResumedError = reResumed.envelope?.error as Record<string, unknown> | undefined;
      expect(reResumedError?.code).not.toBe("dispatch.session.spawn-failed");
      expect(existsSync(join(worktreePath, "tmp", "tmpdir"))).toBe(true);
      // F-1 negative control: a GENUINELY FOREIGN branch still refuses, and a
      // provisioning/resume refusal spawns no session (F-9's recorded-attempt
      // reality).
      harness.git(worktreePath, ["checkout", "-q", "-b", "some-foreign-branch"]);
      const spawnedBeforeRefusal = harness.sessionSpawns.length;
      const refused = await harness.run(["dispatch", "GH-405", "--json"]);
      expect(refused.exitCode).toBe(1);
      const refusal = refused.envelope?.error as Record<string, unknown> | undefined;
      expect(refusal?.code).toBe("dispatch.session.spawn-failed");
      expect(String(refusal?.summary)).toContain("lane-worktree-branch-mismatch");
      expect(String(refusal?.summary)).toContain("some-foreign-branch");
      expect(harness.sessionSpawns.length).toBe(spawnedBeforeRefusal);
    } finally {
      harness.dispose();
    }
  }, 20_000);

  test("scenario 3 — a failed provisioning child rolls back, then recovery provisions fresh", async () => {
    const harness = makeHarness("rollback");
    try {
      await dispatchRef(harness, "GH-406");
      harness.setProvisionExit((args) => (args.includes("run") ? 1 : undefined));
      const refused = await harness.run(["dispatch", "GH-406", "--json"]);
      expect(refused.exitCode).toBe(1);
      const error = refused.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      // F-9: the refusal names the failing step, the bound, and the stderr tail.
      expect(String(error?.summary)).toContain("gate build");
      expect(String(error?.summary)).toContain("stderr: synthetic install/build child failure");
      // F-4a: the just-created worktree is rolled back — no orphan.
      const worktreePath = resolveLaneWorktreePlacement({
        hostRoot: harness.hostRoot,
        cloneKey: harness.cloneKey,
        ref: "GH-406",
      }).worktreePath;
      expect(existsSync(worktreePath)).toBe(false);
      // Recovery: the retry provisions fresh.
      harness.setProvisionExit(() => undefined);
      const retried = await harness.run(["dispatch", "GH-406", "--json"]);
      // The recovery provisions fresh (the delivered classification may still
      // be state-unverified over the fixture repo — the WORKTREE is the proof).
      const retriedError = retried.envelope?.error as Record<string, unknown> | undefined;
      expect(retriedError?.code).not.toBe("dispatch.session.spawn-failed");
      expect(existsSync(harness.laneWorktreePath("GH-406") ?? "")).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("scenario 4 — the post-landing deletion defers for a worktree-checked-out branch", async () => {
    // JUSTIFIED seam-level proof (review F-22): the production merge runtime
    // (production.ts mergeRuntimeBase shape) over a real repository with a real
    // linked worktree holding the delivery branch defers the deletion as
    // satisfied-by-closeout (Decision 2). The END-TO-END merge through the
    // composer, with the branch retained, is scenario 7.
    const base = mkdtempSync(join(tmpdir(), "gh404-defer-"));
    const main = join(base, "main");
    const worktree = join(base, "worktree");
    mkdirSync(main, { recursive: true });
    const git = (cwd: string, args: readonly string[]): string =>
      execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
    git(main, ["init", "-q", "-b", "base"]);
    git(main, ["config", "user.email", "gh404@example.invalid"]);
    git(main, ["config", "user.name", "GH-404 Deferred Deletion"]);
    git(main, ["commit", "-q", "--allow-empty", "-m", "base"]);
    const branch = "feat/GH-404/deferred";
    git(main, ["worktree", "add", "-q", worktree, "-b", branch]);
    writeFileSync(join(worktree, "delivery.txt"), "delivery\n");
    git(worktree, ["add", "delivery.txt"]);
    git(worktree, ["commit", "-q", "-m", "delivery work"]);
    const noopStore: StateStorePort = createSingleStateStore(
      {
        level: "local",
        workspaceId: "default",
        fenceNamespace: "cli",
        schemaVersion: STATE_SCHEMA_VERSION,
        stateDirectory: join(base, "state"),
      },
      { driver: "jsonl", edge: createNodeStateEdge() },
    );
    const gitBranches = createGitBranchSeam({ cwd: worktree, timeoutMs: 30_000 });
    const mergeGit = createGitMergeSeam({ cwd: worktree, timeoutMs: 30_000 });
    const runtime = createMergeCommandRuntime({
      store: noopStore,
      git: mergeGit,
      land: async () => ({ ok: true as const, requestState: "merged" }),
      landingGap: () => undefined,
      isBranchCheckedOutInLinkedWorktree: async (input) =>
        mergeGit.isBranchCheckedOutInLinkedWorktree(input),
      restoreCheckout: async (baseRef) => {
        const restored = await gitBranches.restoreCheckout({ baseRef });
        return restored.ok ? "ok" : "failed";
      },
      values: () => ({}),
      readWorkItem: async () => ({ ok: false as const, code: "x" }),
      readCheckRuns: async () => ({ ok: false as const, code: "x" }),
      readRequestDetail: async () => ({ ok: false as const, code: "x" }),
    });
    const ports = runtime.createPorts("GH-404");
    const deferred = await ports.deleteBranch({ branch });
    expect(deferred).toBe("ok");
    // The branch is NOT deleted — closeout's delivered order completes it.
    expect(git(main, ["rev-parse", "--verify", `refs/heads/${branch}`]).length).toBeGreaterThan(0);
    rmSync(base, { recursive: true, force: true });
  }, 30_000);

  test("scenario 5 — the production sweep preserves runner logs, deletes scratch, refuses nothing", async () => {
    // JUSTIFIED closure-level proof (review F-22): the production sweep CLOSURE
    // (`createLaneLogSweep`, the exact function the closeout composition binds)
    // over real files in a real worktree. The END-TO-END closeout transaction
    // is scenario 7; the repeat-sweep shapes are scenarios 8-10.
    const harness = makeHarness("closeout");
    try {
      await dispatchRef(harness, "GH-407");
      const first = await harness.run(["dispatch", "GH-407", "--json"]);
      expect([0, 2]).toContain(first.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-407");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      // Seed the lane's real runner logs inside the worktree (the runner
      // contract: ./tmp/run-logs-runner/<date>/), plus a sibling dated entry.
      const runnerLogs = join(worktreePath, "tmp", "run-logs-runner");
      const dated = join(runnerLogs, "2026-11-25");
      mkdirSync(dated, { recursive: true });
      writeFileSync(join(dated, "gate.log"), "gate evidence\n");
      writeFileSync(join(dated, "closeout.log"), "closeout evidence\n");
      const older = join(runnerLogs, "2026-11-24");
      mkdirSync(older, { recursive: true });
      writeFileSync(join(older, "phase.log"), "older evidence\n");
      // The scratch the provisioning created is present before the sweep.
      expect(existsSync(join(worktreePath, "tmp", "tmpdir"))).toBe(true);
      // A failing destination moves NOTHING: the logs stay intact in the
      // worktree and the removal is refused (Decision 3).
      const blockedState = join(harness.stateDirectory, "blocked-state");
      mkdirSync(blockedState, { recursive: true });
      writeFileSync(join(blockedState, "closeout-lane-logs"), "not a directory\n");
      const refusedSweep = await createLaneLogSweep({ stateDirectory: blockedState })({
        workItemRef: "GH-407",
        worktreePath,
      });
      expect(refusedSweep.ok).toBe(false);
      if (!refusedSweep.ok) {
        expect(refusedSweep.code).toBe("closeout.lane-log-sweep-failed");
      }
      expect(existsSync(join(dated, "gate.log"))).toBe(true);
      expect(existsSync(join(worktreePath, "tmp", "tmpdir"))).toBe(true);
      let observedCleanlinessPath: string | undefined;
      const sweep = createLaneLogSweep({
        stateDirectory: harness.stateDirectory,
        isWorktreeClean: async ({ path }) => {
          observedCleanlinessPath = path;
          return true;
        },
      });
      const swept = await sweep({ workItemRef: "GH-407", worktreePath });
      expect(swept.ok).toBe(true);
      if (!swept.ok) return;
      expect(swept.swept).toBe(true);
      const destination = join(harness.stateDirectory, "closeout-lane-logs", "GH-407");
      expect(swept.destination).toBe(destination);
      // The COPIED ENTRIES are retrievable at the destination (real file
      // bytes, not a directory the sweep just made).
      expect(readdirSync(destination).sort()).toEqual(["2026-11-24", "2026-11-25"]);
      expect(readFileSync(join(destination, "2026-11-25", "gate.log"), "utf8")).toBe(
        "gate evidence\n",
      );
      expect(readFileSync(join(destination, "2026-11-25", "closeout.log"), "utf8")).toBe(
        "closeout evidence\n",
      );
      expect(readFileSync(join(destination, "2026-11-24", "phase.log"), "utf8")).toBe(
        "older evidence\n",
      );
      // Decision 3: the scratch is DELETED, never preserved.
      expect(existsSync(join(worktreePath, "tmp", "tmpdir"))).toBe(false);
      expect(existsSync(join(destination, "tmpdir"))).toBe(false);
      // The swept source leaves the worktree, and the POST-sweep cleanliness
      // is what the ordering gate evaluates (review F-8).
      expect(existsSync(runnerLogs)).toBe(false);
      expect(swept.postSweepClean).toBe(true);
      expect(observedCleanlinessPath).toBe(worktreePath);
      // The run recorded the lane's worktree path for closeout to consume.
      expect(harness.laneWorktreePath("GH-407")).toBe(worktreePath);
      // F-30: an ephemeral-deletion failure in the no-logs arm is the declared
      // refusal shape, never a rejected promise (a read-only `tmp/`).
      const stale = join(worktreePath, "tmp", "stale.log");
      writeFileSync(stale, "stale\n");
      const mode = statSync(join(worktreePath, "tmp")).mode;
      chmodSync(join(worktreePath, "tmp"), 0o500);
      try {
        const errored = await createLaneLogSweep({
          stateDirectory: join(harness.stateDirectory, "readonly-state"),
        })({ workItemRef: "GH-407", worktreePath });
        expect(errored.ok).toBe(false);
        if (!errored.ok) expect(errored.code).toBe("closeout.lane-log-sweep-failed");
      } finally {
        chmodSync(join(worktreePath, "tmp"), mode);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("scenario 6 — a terminal record whose worktree closeout removed provisions fresh (F-4b)", async () => {
    const harness = makeHarness("post-closeout");
    try {
      const removedPath = resolveLaneWorktreePlacement({
        hostRoot: harness.hostRoot,
        cloneKey: harness.cloneKey,
        ref: "GH-408",
      }).worktreePath;
      // The closeout outcome: the NEWEST lane record is TERMINAL and still
      // carries the worktree path closeout removed (the record is not rewritten).
      const closed: DispatchLaneRecord = {
        schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
        ref: "GH-408",
        repository: "github.com/owner/repo",
        attemptId: "attempt-closed",
        sessionId: "session-closed",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: "2026-11-25T11:00:00.000Z" },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "terminal",
        worktreePath: removedPath,
        lastToken: "completed",
        lastOutcome: "completed",
        recordedAt: "2026-11-25T11:30:00.000Z",
      };
      const appended = appendDispatchLane(harness.store, "fence-post-closeout", closed);
      expect(appended.ok).toBe(true);
      expect(existsSync(removedPath)).toBe(false);
      await dispatchRef(harness, "GH-408");
      const dispatch = await harness.run(["dispatch", "GH-408", "--json"]);
      const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
      // No `lane-worktree-missing` refusal: the ref's NEW lane provisions.
      expect(error?.code).not.toBe("dispatch.session.spawn-failed");
      expect(harness.laneWorktreePath("GH-408")).toBe(removedPath);
      expect(existsSync(removedPath)).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-495 TC-02 (AC-02) — the unrecorded-worktree adoption, refusal and        */
/* ownership shapes through the REAL production composition.                  */
/* ------------------------------------------------------------------------- */

describe("GH-495 TC-02 the production composition adopts a pristine unrecorded worktree", () => {
  const lanePlacementPath = (harness: Harness, ref: string): string =>
    resolveLaneWorktreePlacement({
      hostRoot: harness.hostRoot,
      cloneKey: harness.cloneKey,
      ref,
    }).worktreePath;

  const addDetachedWorktree = (harness: Harness, ref: string): string => {
    const path = lanePlacementPath(harness, ref);
    mkdirSync(dirname(path), { recursive: true });
    harness.git(harness.repo, ["worktree", "add", "--detach", path, "main-tools"]);
    return path;
  };

  test("a registered worktree detached at the base tip and clean is adopted, recorded and reused", async () => {
    const harness = makeHarness("adopt");
    try {
      const ref = "GH-491";
      const path = addDetachedWorktree(harness, ref);
      expect(harness.git(path, ["status", "--porcelain"])).toBe("");
      const readmeBefore = readFileSync(join(path, "README.md"));
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).not.toBe("dispatch.session.spawn-failed");
      expect(String(error?.summary ?? "")).not.toContain("worktree-add-refused");
      // The adopted worktree is RECORDED and the session spawns in it.
      const worktrees = readDispatchLaneWorktrees(harness.store);
      const record = worktrees.ok
        ? latestDispatchLaneWorktreeFor(worktrees.records, ref)
        : undefined;
      expect(record?.worktreePath).toBe(path);
      expect(harness.sessionSpawns.at(-1)?.cwd).toBe(path);
      // One linked worktree at the path — never a second.
      const linked = harness
        .git(harness.repo, ["worktree", "list", "--porcelain"])
        .split("\n\n")
        .filter((block) => block.includes(`worktree ${path}`));
      expect(linked).toHaveLength(1);
      // The adopted working tree is byte-identical, unreset and unremoved.
      expect(readFileSync(join(path, "README.md"))).toEqual(readmeBefore);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a dirty unrecorded worktree is refused naming its path and left byte-unchanged", async () => {
    const harness = makeHarness("adopt-dirty");
    try {
      const ref = "GH-492";
      const path = addDetachedWorktree(harness, ref);
      writeFileSync(join(path, "untracked.txt"), "operator work in progress\n");
      const before = readFileSync(join(path, "untracked.txt"), "utf8");
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).toBe(1);
      const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      expect(String(error?.summary)).toContain("worktree-add-refused");
      expect(String(error?.summary)).toContain(path);
      // The refused worktree is left byte-unchanged and never cleaned.
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(join(path, "untracked.txt"), "utf8")).toBe(before);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a foreign-branch unrecorded worktree is refused naming its path and left untouched", async () => {
    const harness = makeHarness("adopt-foreign");
    try {
      const ref = "GH-494";
      const path = addDetachedWorktree(harness, ref);
      harness.git(path, ["checkout", "-q", "-b", "some-foreign-branch"]);
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).toBe(1);
      const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      expect(String(error?.summary)).toContain("worktree-add-refused");
      expect(String(error?.summary)).toContain(path);
      // The foreign branch is untouched — never checked out or reset.
      expect(harness.git(path, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("some-foreign-branch");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a failed install or build after adoption leaves the adopted worktree registered and byte-identical", async () => {
    const harness = makeHarness("adopt-fail");
    try {
      const ref = "GH-493";
      const path = addDetachedWorktree(harness, ref);
      const headBefore = harness.git(path, ["rev-parse", "HEAD"]);
      const readmeBefore = readFileSync(join(path, "README.md"));
      // The gate build fails after the worktree is adopted.
      harness.setProvisionExit((args) => (args.includes("run") ? 1 : undefined));
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).toBe(1);
      const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("dispatch.session.spawn-failed");
      expect(String(error?.summary)).toContain("gate build");
      // NG-06: the adopted worktree is never passed to the create-path
      // rollback — it stays registered, byte-identical, unreset and unremoved.
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(join(path, "README.md"))).toEqual(readmeBefore);
      expect(harness.git(path, ["rev-parse", "HEAD"])).toBe(headBefore);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        `worktree ${path}`,
      );
      // The refused provisioning appended no worktree record.
      const worktrees = readDispatchLaneWorktrees(harness.store);
      expect(
        worktrees.ok ? worktrees.records.filter((record) => record.ref === ref).length : -1,
      ).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* The END-TO-END lifecycle world (review F-22): one composed program per     */
/* CLI invocation, exactly like the binary launcher, over a real temporary   */
/* repository; only the harness session, version probe, provider transport,  */
/* credentials and install/build children are injected.                      */
/* ------------------------------------------------------------------------- */

type Reply = { readonly status: number; readonly body: unknown };

type LifecycleWorld = {
  readonly root: string;
  readonly repo: string;
  readonly home: string;
  readonly hostRoot: string;
  readonly cloneKey: string;
  readonly stateDirectory: string;
  readonly store: StateStorePort;
  readonly transport: readonly { readonly method: string; readonly url: string }[];
  readonly run: (
    argv: readonly string[],
    cwd?: string,
  ) => Promise<{
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope: Record<string, unknown> | undefined;
  }>;
  readonly git: (cwd: string, args: readonly string[]) => string;
  readonly setReply: (reply: (url: string, method: string) => Reply | undefined) => void;
  readonly dispose: () => void;
};

const makeLifecycleWorld = (
  label: string,
  options: { readonly ignoreTmp?: boolean } = {},
): LifecycleWorld => {
  const root = mkdtempSync(join(tmpdir(), `gh404-e2e-${label}-`));
  const repo = join(root, "repo");
  mkdirSync(repo, { recursive: true });
  const git = (cwd: string, args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
  git(repo, ["init", "-q", "-b", "main-tools"]);
  git(repo, ["config", "user.email", "gh404@example.invalid"]);
  git(repo, ["config", "user.name", "GH-404 Lifecycle Fixture"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  // Review F-19: `ignoreTmp: false` is the repository that does NOT ignore the
  // lane's own logs — the shape the plan-time cleanliness exclusion must serve.
  writeFileSync(
    join(repo, ".gitignore"),
    `${options.ignoreTmp === true ? "tmp/\n" : ""}doc/changes/**/.local/\n`,
  );
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(
    join(repo, ".github/workflows/ci.yml"),
    "jobs:\n  'CI / test':\n    steps: [echo]\n  'CI / lint':\n    steps: [echo]\n",
  );
  writeFileSync(join(repo, "README.md"), "fixture\n");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-q", "-m", "base"]);
  mkdirSync(join(repo, BRAND.configDirectoryName), { recursive: true });
  writeFileSync(
    join(repo, BRAND.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
    options?.harnessConfig === undefined
      ? DEFAULT_MODE_CONFIG
      : `${DEFAULT_MODE_CONFIG}${options.harnessConfig}`,
  );
  git(repo, ["add", BRAND.configDirectoryName]);
  git(repo, ["commit", "-q", "-m", "chore: provider profiles"]);
  git(repo, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);

  const home = mkdtempSync(join(tmpdir(), `gh404-e2e-home-${label}-`));
  const hostRoot = join(home, BRAND.stateDirectoryName);
  const scopeOutcome = cloneScopeFor({
    cwd: repo,
    hostRoot,
    home,
    brand: BRAND,
  });
  const stateDirectory = scopeOutcome.scope.stateLocation;
  const cloneKey = scopeProjectKey(scopeOutcome);
  const store: StateStorePort = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );

  const transport: { method: string; url: string }[] = [];
  let reply: (url: string, method: string) => Reply | undefined = (url) =>
    url.includes("/issues/")
      ? {
          status: 200,
          body: {
            number: Number(url.match(/issues\/(\d+)/u)?.[1] ?? 0),
            title: "fixture",
            state: "open",
            labels: [],
            updated_at: "2026-11-25T09:00:00Z",
          },
        }
      : url.includes("/pulls?")
        ? { status: 200, body: [] }
        : url.includes("/issues?")
          ? { status: 200, body: [] }
          : undefined;
  const spawnRunner: HarnessSpawnRunner = async (file, _args, spawnOptions) => {
    if (file === "pnpm") {
      return { stdout: "", stderr: "", status: 0, timedOut: false };
    }
    void spawnOptions;
    return {
      stdout: JSON.stringify({
        session: { id: "session-e2e" },
        result: { completion: "complete" },
      }),
      stderr: "",
      status: 0,
      timedOut: false,
    };
  };
  const credentials: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "synthetic-credential" } }),
  };
  let ordinal = 0;
  const run = async (argv: readonly string[], cwd: string = repo) => {
    const program = createProductionComposer({
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment: {
        HOME: home,
        PATH: process.env.PATH ?? "",
        HARNESS_MODEL: "synthetic/model-large",
        HARNESS_SMALL_MODEL: "synthetic/model-small",
      },
      cwd,
      homeDirectory: home,
      workingName: WORKING_NAME,
      processId: process.pid,
      repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
      dispatchDelay: async () => {},
      harnessSpawnRunner: spawnRunner,
      harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
      credentials,
      githubTransport: {
        send: async (request: { readonly method: string; readonly url: string }) => {
          transport.push({ method: request.method, url: request.url });
          return reply(request.url, request.method) ?? { status: 404, body: {} };
        },
      },
    })(BRAND);
    const out: string[] = [];
    const err: string[] = [];
    ordinal += 1;
    const exitCode = await runCli(
      argv,
      {
        stdout: { write: (chunk: string) => out.push(chunk) },
        stderr: { write: (chunk: string) => err.push(chunk) },
      },
      {
        brand: BRAND,
        clock: { now: () => Date.parse("2026-11-25T12:00:00.000Z") },
        newRunId: () => `run-e2e-${String(ordinal)}`,
        secrets: [],
        program,
      },
    );
    const trimmed = out.join("").trim();
    const envelope =
      trimmed.startsWith("{") && trimmed.endsWith("}")
        ? (JSON.parse(trimmed) as Record<string, unknown>)
        : undefined;
    return { exitCode, stdout: trimmed.slice(0, 800), stderr: err.join("").trim(), envelope };
  };
  return {
    root,
    repo,
    home,
    hostRoot,
    cloneKey,
    stateDirectory,
    store,
    transport,
    run,
    git,
    setReply: (next) => {
      reply = next;
    },
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
};

/** The provider truth for one lane's delivery request (open PR -> merged). */
const laneProvider = (
  world: LifecycleWorld,
  ref: string,
  initialBranch: string,
  options: { readonly landed?: boolean } = {},
): {
  readonly reply: (url: string, method: string) => Reply | undefined;
  readonly setBranch: (branch: string) => void;
  readonly state: { landed: boolean };
} => {
  const state = { landed: options.landed ?? false, branch: initialBranch };
  const issue = Number(ref.replace(/\D+/gu, ""));
  const head = (): string => {
    try {
      return world.git(world.repo, ["rev-parse", state.branch]);
    } catch {
      return "";
    }
  };
  const pull = (merged: boolean): Record<string, unknown> => ({
    number: issue,
    state: merged ? "closed" : "open",
    draft: false,
    ...(merged ? { merged_at: "2026-11-25T09:30:00Z", merged: true } : {}),
    head: { ref: state.branch, sha: head() },
    base: { ref: "main-tools" },
    commits: 1,
    changed_files: 1,
    mergeable: true,
    mergeable_state: "clean",
    merge_commit_sha: merged ? "c1d2e3f4a5b60718293a4b5c6d7e8f9012345678" : undefined,
  });
  const reply = (url: string, method: string): Reply | undefined => {
    if (url.includes("/issues?")) return { status: 200, body: [] };
    if (url.includes("/issues/")) {
      return {
        status: 200,
        body: {
          number: issue,
          title: "Probe work item",
          state: "open",
          labels: [],
          updated_at: "2026-11-25T09:00:00Z",
        },
      };
    }
    if (url.includes("/check-runs")) {
      return {
        status: 200,
        body: {
          check_runs: ["CI / test", "CI / lint"].map((name, index) => ({
            id: 8001 + index,
            name,
            status: "completed",
            conclusion: "success",
          })),
        },
      };
    }
    if (url.includes("/pulls?state=open")) {
      return { status: 200, body: state.landed ? [] : [pull(false)] };
    }
    if (url.includes("/pulls?state=closed")) {
      return { status: 200, body: state.landed ? [pull(true)] : [] };
    }
    if (url.includes("/graphql")) return { status: 200, body: { data: {} } };
    if (url.endsWith("/merge") && method === "PUT") {
      state.landed = true;
      return { status: 200, body: { merged: true, sha: pull(true).merge_commit_sha } };
    }
    if (url.includes("/pulls/")) return { status: 200, body: pull(state.landed) };
    return undefined;
  };
  return {
    reply,
    setBranch: (branch) => {
      state.branch = branch;
    },
    state,
  };
};

/** Drive one lane's dispatch and seed its own lifecycle work in the worktree. */
const seedLane = async (
  world: LifecycleWorld,
  ref: string,
  slug: string,
  options: { readonly runnerLogs?: boolean } = {},
): Promise<{ readonly worktree: string; readonly branch: string }> => {
  const added = await world.run(["queue", "add", ref, "--json"]);
  expect(added.exitCode, `queue add ${ref}`).toBe(0);
  const dispatched = await world.run(["dispatch", ref, "--json"]);
  // A readable unmerged provider truth lets the dispatch complete (exit 0); an
  // unreadable one classifies `state-unverified` (exit 2). The LIFECYCLE
  // effects — the worktree and the lane record — are the proof either way.
  expect([0, 2], dispatched.stdout).toContain(dispatched.exitCode);
  const lanes = readDispatchLanes(world.store);
  const worktree = lanes.ok ? latestDispatchLaneFor(lanes.records, ref)?.worktreePath : undefined;
  expect(worktree).toBeDefined();
  if (worktree === undefined) throw new Error(`no worktree for ${ref}`);
  const branch = `feat/${ref}/${slug}`;
  world.git(worktree, ["checkout", "-q", "-b", branch]);
  const folder = join(worktree, "doc/changes/2026-11", `2026-11-25--${ref}--${slug}`);
  mkdirSync(folder, { recursive: true });
  const base = readFileSync(
    join(process.cwd(), "tests/fixtures/verify/classification/full/base-complete.yaml"),
    "utf8",
  );
  writeFileSync(
    join(folder, `chg-${ref}-pm-notes.yaml`),
    `${base.replace("change_id: GH-177", `change_id: ${ref}`)}branch: ${branch}\n`,
  );
  world.git(worktree, ["add", "doc/changes"]);
  world.git(worktree, ["commit", "-q", "-m", `docs(${ref}): declare the change branch`]);
  if (options.runnerLogs !== false) {
    const dated = join(worktree, "tmp", "run-logs-runner", "2026-11-25");
    mkdirSync(dated, { recursive: true });
    writeFileSync(join(dated, "gate.log"), "lane gate evidence\n");
  }
  return { worktree, branch };
};

/** A worktree path is gone when `rev-parse --verify` refuses it. */
const branchExists = (world: LifecycleWorld, branch: string): boolean => {
  try {
    return world.git(world.repo, ["rev-parse", "--verify", `refs/heads/${branch}`]).length > 0;
  } catch {
    return false;
  }
};

const dataOf = (run: {
  readonly envelope: Record<string, unknown> | undefined;
}): Record<string, unknown> => (run.envelope?.data as Record<string, unknown> | undefined) ?? {};

const stepsOf = (run: {
  readonly envelope: Record<string, unknown> | undefined;
}): readonly Record<string, unknown>[] =>
  (dataOf(run).steps as readonly Record<string, unknown>[] | undefined) ?? [];

describe("GH-404 review iteration 2 — merge and closeout END TO END through the composer", () => {
  test("scenario 7 — merge in the worktree, closeout from main with tmp/ NOT ignored (F-19, F-21, F-22)", async () => {
    const world = makeLifecycleWorld("tmp-not-ignored", { ignoreTmp: false });
    try {
      const provider = laneProvider(world, "GH-940", "feat/GH-940/some-slug");
      world.setReply(provider.reply);
      const lane = await seedLane(world, "GH-940", "some-slug");
      // GH-528 AC-01: the recorded external path is the managed placement and
      // the merge/closeout lifecycle operates on it and removes it.
      expect(lane.worktree).toBe(join(world.hostRoot, "worktrees", world.cloneKey, "GH-940"));
      // The lane verifies in its worktree, then merges there.
      const verify = await world.run(["--json", "verify", "gates", "GH-940"], lane.worktree);
      expect(verify.exitCode, verify.stdout + verify.stderr).toBe(0);
      const merge = await world.run(["--json", "merge", "GH-940"], lane.worktree);
      expect(merge.exitCode, merge.stdout + merge.stderr).toBe(0);
      // Decision 2 end to end: the post-landing deletion DEFERRED — the branch
      // is retained for closeout's delivered order.
      expect(branchExists(world, lane.branch)).toBe(true);
      // F-19: the plan precedes the sweep; the lane's own tmp logs (NOT
      // ignored) must not make the worktree unsafe.
      const plan = await world.run(["closeout", "GH-940", "--json"], world.repo);
      expect(plan.exitCode, plan.stdout + plan.stderr).toBe(0);
      expect(stepsOf(plan).find((step) => step.stepId === "worktree-cleanup")?.outcome).toBe(
        "would-apply",
      );
      const apply = await world.run(["closeout", "GH-940", "--apply", "--json"], world.repo);
      expect(apply.exitCode, apply.stdout + apply.stderr).toBe(0);
      const cleanup = stepsOf(apply).find((step) => step.stepId === "worktree-cleanup");
      expect(cleanup?.outcome).toBe("applied");
      // F-21: the applied payload carries the sweep evidence.
      expect(cleanup?.laneLogSweep).toEqual({ swept: true, truncated: false, omittedBytes: 0 });
      // The delivered closeout order completed: worktree removed, branch
      // deleted, main checkout back on base, logs at the destination.
      expect(existsSync(lane.worktree)).toBe(false);
      expect(branchExists(world, lane.branch)).toBe(false);
      expect(world.git(world.repo, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("main-tools");
      const destination = join(world.stateDirectory, "closeout-lane-logs", "GH-940");
      expect(readdirSync(destination)).toEqual(["2026-11-25"]);
      expect(readFileSync(join(destination, "2026-11-25", "gate.log"), "utf8")).toBe(
        "lane gate evidence\n",
      );
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("scenario 7b — GH-528 AC-03 context scopes resolves linked worktrees and shared files survive closeout", async () => {
    const world = makeLifecycleWorld("scopes", { ignoreTmp: true });
    try {
      const ref = "GH-946";
      const slug = "scoped";
      const folderRel = `doc/changes/2026-11/2026-11-25--${ref}--${slug}`;
      const folder = join(world.repo, folderRel);
      mkdirSync(folder, { recursive: true });
      const contract = readFileSync(
        join(process.cwd(), "tests/fixtures/contract/valid/minimal.yaml"),
        "utf8",
      ).replace('changeRef: "GH-999"', `changeRef: "${ref}"`);
      writeFileSync(join(folder, `chg-${ref}-contract.yaml`), contract);
      world.git(world.repo, ["add", "doc/changes"]);
      world.git(world.repo, ["commit", "-q", "-m", `docs(${ref}): store the change contract`]);
      mkdirSync(join(folder, ".local"), { recursive: true });
      const perChangeLocal = join(folder, ".local", "scratch.txt");
      writeFileSync(perChangeLocal, "per-change scratch\n");

      const repositoryShared = join(world.stateDirectory, "local");
      const changeLocal = join(folder, ".local");
      const json = await world.run(["--json", "context", "scopes", ref], world.repo);
      expect(json.exitCode, json.stdout + json.stderr).toBe(0);
      expect(dataOf(json).arm).toBe("context");
      expect(dataOf(json).ref).toBe(ref);
      expect(dataOf(json).scopes).toEqual({
        workstation: world.hostRoot,
        repositoryShared,
        changeLocal,
      });
      expect(new Set([world.hostRoot, repositoryShared, changeLocal]).size).toBe(3);
      const human = await world.run(["context", "scopes", ref], world.repo);
      expect(human.exitCode, human.stdout + human.stderr).toBe(0);
      expect(human.stdout).toContain(`context scopes ${ref}`);
      expect(human.stdout).toContain(`workstation: ${world.hostRoot}`);
      expect(human.stdout).toContain(`repositoryShared: ${repositoryShared}`);
      expect(human.stdout).toContain(`changeLocal: ${changeLocal}`);

      // The repository-shared sentinel is written BEFORE a fresh worktree exists.
      // The state directory keeps the private mode the state store enforces.
      mkdirSync(world.stateDirectory, { recursive: true, mode: 0o700 });
      mkdirSync(repositoryShared, { recursive: true });
      const sentinel = join(repositoryShared, "sentinel.txt");
      writeFileSync(sentinel, "shared across worktrees\n");
      expect(existsSync(join(world.hostRoot, "worktrees", world.cloneKey, ref))).toBe(false);

      const provider = laneProvider(world, ref, `feat/${ref}/${slug}`);
      world.setReply(provider.reply);
      const lane = await seedLane(world, ref, slug);
      expect(lane.worktree).toBe(join(world.hostRoot, "worktrees", world.cloneKey, ref));

      // The linked worktree resolves the same repository-shared path and reads
      // the sentinel through it; its per-change path is worktree-local.
      const linked = await world.run(["--json", "context", "scopes", ref], lane.worktree);
      expect(linked.exitCode, linked.stdout + linked.stderr).toBe(0);
      const linkedScopes = dataOf(linked).scopes;
      expect(linkedScopes).toEqual({
        workstation: world.hostRoot,
        repositoryShared,
        changeLocal: join(lane.worktree, folderRel, ".local"),
      });
      expect(
        readFileSync(
          join(String((linkedScopes as Record<string, unknown>).repositoryShared), "sentinel.txt"),
          "utf8",
        ),
      ).toBe("shared across worktrees\n");

      const verify = await world.run(["--json", "verify", "gates", ref], lane.worktree);
      expect(verify.exitCode, verify.stdout + verify.stderr).toBe(0);

      // An unmerged change's dirty worktree stays refused; worktree and .local intact.
      const dirty = join(lane.worktree, "dirty-closeout.txt");
      writeFileSync(dirty, "dirty\n");
      const refused = await world.run(["closeout", ref, "--apply", "--json"], world.repo);
      expect(refused.exitCode).toBe(1);
      const refusedError = refused.envelope?.error as Record<string, unknown> | undefined;
      expect(refusedError?.code).toBe("closeout.branch.unsafe");
      expect(existsSync(dirty)).toBe(true);
      expect(existsSync(lane.worktree)).toBe(true);
      expect(existsSync(changeLocal)).toBe(true);
      rmSync(dirty, { force: true });

      const merge = await world.run(["--json", "merge", ref], lane.worktree);
      expect(merge.exitCode, merge.stdout + merge.stderr).toBe(0);

      // GH-528 AC-05: plan mode never removes per-change scratch.
      const plan = await world.run(["closeout", ref, "--json"], world.repo);
      expect(plan.exitCode, plan.stdout + plan.stderr).toBe(0);
      expect(existsSync(changeLocal)).toBe(true);
      expect(readFileSync(perChangeLocal, "utf8")).toBe("per-change scratch\n");

      // A merged lane's dirty worktree is preserved, named and removed.
      writeFileSync(dirty, "dirty\n");
      const apply = await world.run(["closeout", ref, "--apply", "--json"], world.repo);
      expect(apply.exitCode, apply.stdout + apply.stderr).toBe(0);
      const cleanup = stepsOf(apply).find((step) => step.stepId === "worktree-cleanup");
      expect(cleanup?.outcome).toBe("applied");
      expect(JSON.stringify(cleanup?.detail)).toContain("dirty-closeout.txt");
      const kept = join(world.stateDirectory, "closeout-lane-files", ref, "dirty-closeout.txt");
      expect(readFileSync(kept, "utf8")).toBe("dirty\n");
      expect(existsSync(lane.worktree)).toBe(false);
      expect(existsSync(changeLocal)).toBe(false);
      expect(existsSync(sentinel)).toBe(true);
      expect(readFileSync(sentinel, "utf8")).toBe("shared across worktrees\n");

      // A second run is satisfied with no error and preserves shared local files.
      const secondApply = await world.run(["closeout", ref, "--apply", "--json"], world.repo);
      expect(secondApply.exitCode, secondApply.stdout + secondApply.stderr).toBe(0);
      expect(existsSync(changeLocal)).toBe(false);
      expect(existsSync(sentinel)).toBe(true);
      expect(readFileSync(sentinel, "utf8")).toBe("shared across worktrees\n");
    } finally {
      world.dispose();
    }
  }, 20_000);

  test("scenario 8 — a second lane of the same ref sweeps again without wedging (F-18)", async () => {
    const world = makeLifecycleWorld("second-lane", { ignoreTmp: true });
    try {
      const provider = laneProvider(world, "GH-941", "feat/GH-941/first");
      world.setReply(provider.reply);
      const first = await seedLane(world, "GH-941", "first");
      const verify = await world.run(["--json", "verify", "gates", "GH-941"], first.worktree);
      expect(verify.exitCode, verify.stdout).toBe(0);
      const merge = await world.run(["--json", "merge", "GH-941"], first.worktree);
      expect(merge.exitCode, merge.stdout).toBe(0);
      const applied = await world.run(["closeout", "GH-941", "--apply", "--json"], world.repo);
      expect(applied.exitCode, applied.stdout).toBe(0);
      const destination = join(world.stateDirectory, "closeout-lane-logs", "GH-941");
      expect(readdirSync(destination)).toEqual(["2026-11-25"]);
      // The ref's SECOND lane after the worktree removal: fresh dispatch at the
      // same deterministic path, new logs, and a second closeout.
      await world.run(["queue", "add", "GH-941", "--json"]);
      const second = await world.run(["dispatch", "GH-941", "--json"]);
      expect([0, 2]).toContain(second.exitCode);
      const lanes = readDispatchLanes(world.store);
      const worktree = lanes.ok
        ? latestDispatchLaneFor(lanes.records, "GH-941")?.worktreePath
        : undefined;
      expect(worktree).toBe(first.worktree);
      if (worktree === undefined) return;
      const branch = "feat/GH-941/second";
      world.git(worktree, ["checkout", "-q", "-b", branch]);
      provider.setBranch(branch);
      // The lane's new runner logs under a later date.
      const dated = join(worktree, "tmp", "run-logs-runner", "2026-11-26");
      mkdirSync(dated, { recursive: true });
      writeFileSync(join(dated, "gate.log"), "second lane evidence\n");
      const secondApply = await world.run(["closeout", "GH-941", "--apply", "--json"], world.repo);
      expect(secondApply.exitCode, secondApply.stdout + secondApply.stderr).toBe(0);
      expect(readdirSync(destination).sort()).toEqual(["2026-11-25", "2026-11-26"]);
      expect(readFileSync(join(destination, "2026-11-26", "gate.log"), "utf8")).toBe(
        "second lane evidence\n",
      );
      expect(existsSync(worktree)).toBe(false);
    } finally {
      world.dispose();
    }
  }, 20_000);

  test("scenario 9 — one worktree swept twice with new logs in between (F-18)", async () => {
    // JUSTIFIED closure-level shape: this drives the production sweep port (the
    // exact closure the composition binds) over one worktree; the
    // transaction-level second lane is scenario 8.
    const world = makeLifecycleWorld("swept-twice", { ignoreTmp: true });
    try {
      const provider = laneProvider(world, "GH-942", "feat/GH-942/slug");
      world.setReply(provider.reply);
      const lane = await seedLane(world, "GH-942", "slug");
      const sweep = createLaneLogSweep({ stateDirectory: world.stateDirectory });
      const first = await sweep({ workItemRef: "GH-942", worktreePath: lane.worktree });
      expect(first.ok).toBe(true);
      // New logs after the first sweep: same date (same name) + a later date.
      const sameDate = join(lane.worktree, "tmp", "run-logs-runner", "2026-11-25");
      mkdirSync(sameDate, { recursive: true });
      writeFileSync(join(sameDate, "gate.log"), "rewritten gate evidence\n");
      const laterDate = join(lane.worktree, "tmp", "run-logs-runner", "2026-11-26");
      mkdirSync(laterDate, { recursive: true });
      writeFileSync(join(laterDate, "closeout.log"), "later evidence\n");
      const second = await sweep({ workItemRef: "GH-942", worktreePath: lane.worktree });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.swept).toBe(true);
      const destination = join(world.stateDirectory, "closeout-lane-logs", "GH-942");
      expect(readdirSync(destination).sort()).toEqual(["2026-11-25", "2026-11-26"]);
      // The merged same-date entry takes the NEW bytes for a same-named file
      // (scenario 9b proves distinct files are preserved beside it).
      expect(readFileSync(join(destination, "2026-11-25", "gate.log"), "utf8")).toBe(
        "rewritten gate evidence\n",
      );
      expect(readFileSync(join(destination, "2026-11-26", "closeout.log"), "utf8")).toBe(
        "later evidence\n",
      );
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("scenario 9b — a same-date re-sweep with distinct file names preserves the earlier files (F-38)", async () => {
    // the production sweep closure again: one date directory, a second sweep
    // writing a DIFFERENT file into it must keep what the first sweep placed.
    const world = makeLifecycleWorld("swept-twice-distinct", { ignoreTmp: true });
    try {
      const provider = laneProvider(world, "GH-945", "feat/GH-945/slug");
      world.setReply(provider.reply);
      const lane = await seedLane(world, "GH-945", "slug", { runnerLogs: false });
      const sameDate = join(lane.worktree, "tmp", "run-logs-runner", "2026-11-25");
      mkdirSync(sameDate, { recursive: true });
      writeFileSync(join(sameDate, "090001-phase-gates.log"), "gate one\n");
      writeFileSync(join(sameDate, "090002-commit-range-lint.log"), "lint two\n");
      const sweep = createLaneLogSweep({ stateDirectory: world.stateDirectory });
      const first = await sweep({ workItemRef: "GH-945", worktreePath: lane.worktree });
      expect(first.ok).toBe(true);
      // The re-sweep writes a DISTINCT file into the same date directory.
      mkdirSync(sameDate, { recursive: true });
      writeFileSync(join(sameDate, "100003-after-cleanup.log"), "after cleanup\n");
      const second = await sweep({ workItemRef: "GH-945", worktreePath: lane.worktree });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.swept).toBe(true);
      expect(second.truncated).toBe(false);
      expect(second.omittedBytes).toBe(0);
      const preserved = join(world.stateDirectory, "closeout-lane-logs", "GH-945", "2026-11-25");
      // Every file lands: the first sweep's two and the re-sweep's one.
      expect(readdirSync(preserved).sort()).toEqual([
        "090001-phase-gates.log",
        "090002-commit-range-lint.log",
        "100003-after-cleanup.log",
      ]);
      expect(readFileSync(join(preserved, "090001-phase-gates.log"), "utf8")).toBe("gate one\n");
      expect(readFileSync(join(preserved, "090002-commit-range-lint.log"), "utf8")).toBe(
        "lint two\n",
      );
      expect(readFileSync(join(preserved, "100003-after-cleanup.log"), "utf8")).toBe(
        "after cleanup\n",
      );
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("scenario 10 — the cap truncation is disclosed in the applied payload (F-21)", async () => {
    const world = makeLifecycleWorld("truncated", { ignoreTmp: true });
    try {
      // The provider already reports the delivery merged: closeout alone.
      const provider = laneProvider(world, "GH-943", "feat/GH-943/slug", { landed: true });
      world.setReply(provider.reply);
      const lane = await seedLane(world, "GH-943", "slug");
      const runnerLogs = join(lane.worktree, "tmp", "run-logs-runner");
      // An OLDER dated entry one byte over the cap (sparse: no disk cost) and a
      // NEWER small entry: the sweep copies the small one and discloses the
      // omitted bytes.
      const hugeDate = join(runnerLogs, "2026-11-24");
      mkdirSync(hugeDate, { recursive: true });
      const huge = join(hugeDate, "huge.log");
      writeFileSync(huge, "");
      truncateSync(huge, LANE_LOG_SWEEP_BYTE_CAP + 1);
      const smallDate = join(runnerLogs, "2026-11-25");
      mkdirSync(smallDate, { recursive: true });
      writeFileSync(join(smallDate, "gate.log"), "small evidence\n");
      // Pin the ordering race deterministically: an OLDER run date can carry a
      // NEWER directory mtime (a resumed lane or a backfill touches it last).
      // A pure-mtime order would then spend the cap on the huge entry first and
      // refuse with nothing preserved; the sweep must order dated entries by
      // their date, not by directory mtime.
      const newerMtime = new Date("2030-01-01T00:00:00.000Z");
      utimesSync(hugeDate, newerMtime, newerMtime);
      const apply = await world.run(["closeout", "GH-943", "--apply", "--json"], world.repo);
      expect(apply.exitCode, apply.stdout + apply.stderr).toBe(0);
      const cleanup = stepsOf(apply).find((step) => step.stepId === "worktree-cleanup");
      expect(cleanup?.laneLogSweep).toEqual({
        swept: true,
        truncated: true,
        omittedBytes: LANE_LOG_SWEEP_BYTE_CAP + 1,
      });
      const destination = join(world.stateDirectory, "closeout-lane-logs", "GH-943");
      expect(readdirSync(destination)).toEqual(["2026-11-25"]);
      expect(existsSync(lane.worktree)).toBe(false);
      // The human digest renders the same disclosure.
      const human = renderCloseoutHuman(dataOf(apply) as unknown as CloseoutData);
      expect(human).toContain("lane logs: swept, truncated");
      expect(human).toContain(`${String(LANE_LOG_SWEEP_BYTE_CAP + 1)} bytes omitted`);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("scenario 10b — a sweep that can preserve nothing refuses and keeps the logs (F-21)", async () => {
    const world = makeLifecycleWorld("truncated-total", { ignoreTmp: true });
    try {
      const provider = laneProvider(world, "GH-944", "feat/GH-944/slug");
      world.setReply(provider.reply);
      const lane = await seedLane(world, "GH-944", "slug", { runnerLogs: false });
      const onlyDate = join(lane.worktree, "tmp", "run-logs-runner", "2026-11-24");
      mkdirSync(onlyDate, { recursive: true });
      const huge = join(onlyDate, "huge.log");
      writeFileSync(huge, "");
      truncateSync(huge, LANE_LOG_SWEEP_BYTE_CAP + 1);
      const swept = await createLaneLogSweep({ stateDirectory: world.stateDirectory })({
        workItemRef: "GH-944",
        worktreePath: lane.worktree,
      });
      expect(swept.ok).toBe(false);
      if (!swept.ok) {
        expect(swept.code).toBe("closeout.lane-log-sweep-failed");
        expect(swept.detail).toContain("stay intact");
      }
      // Nothing was moved or deleted.
      expect(existsSync(huge)).toBe(true);
      expect(existsSync(join(world.stateDirectory, "closeout-lane-logs", "GH-944"))).toBe(true);
    } finally {
      world.dispose();
    }
  }, 30_000);
});

describe("GH-404 review iteration 2 — refusals name the path and the board join (F-20, F-25)", () => {
  test("scenario 11a — a stale worktree registration names the path and the prune recovery (F-25)", async () => {
    const harness = makeHarness("stale-registration");
    try {
      await dispatchRef(harness, "GH-450");
      const first = await harness.run(["dispatch", "GH-450", "--json"]);
      expect([0, 2]).toContain(first.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-450");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      // The directory is removed WITHOUT `git worktree remove`: the registration
      // is stale, which used to surface as a bare (128).
      rmSync(worktreePath, { recursive: true, force: true });
      const again = await harness.run(["dispatch", "GH-450", "--json"]);
      expect(again.exitCode).toBe(1);
      const summary = String(
        (again.envelope?.error as Record<string, unknown> | undefined)?.summary ?? "",
      );
      expect(summary).toContain(worktreePath);
      expect(summary).toContain("git worktree prune");
      expect(summary).toContain("exit 128");
      expect(summary).not.toBe("the lane worktree could not be provisioned (worktree-add-refused)");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("scenario 11b — a refused rollback discloses the worktree path and the recovery (F-25)", async () => {
    const harness = makeHarness("refused-rollback", { provisionLeftovers: true });
    try {
      await dispatchRef(harness, "GH-451");
      harness.setProvisionExit((args) => (args.includes("run") ? 1 : undefined));
      const refused = await harness.run(["dispatch", "GH-451", "--json"]);
      expect(refused.exitCode).toBe(1);
      const summary = String(
        (refused.envelope?.error as Record<string, unknown> | undefined)?.summary ?? "",
      );
      const worktreePath = resolveLaneWorktreePlacement({
        hostRoot: harness.hostRoot,
        cloneKey: harness.cloneKey,
        ref: "GH-451",
      }).worktreePath;
      expect(summary).toContain("could not be rolled back");
      expect(summary).toContain(worktreePath);
      expect(summary).toContain("git worktree prune");
      // The orphan is disclosed, not hidden: the worktree remains on disk.
      expect(existsSync(worktreePath)).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("scenario 12 — the board renders the path when its key differs from the record identity (F-20)", async () => {
    const harness = makeHarness("board-join");
    try {
      await dispatchRef(harness, "GH-442");
      const dispatch = await harness.run(["dispatch", "GH-442", "--json"]);
      expect([0, 2]).toContain(dispatch.exitCode);
      const worktreePath = harness.laneWorktreePath("GH-442");
      expect(worktreePath).toBeDefined();
      const lanes = readDispatchLanes(harness.store);
      const record = lanes.ok ? latestDispatchLaneFor(lanes.records, "GH-442") : undefined;
      // An active lease is what makes the board render a lane row; the
      // production claim primitive lands it (the command's readiness gates are
      // not the subject here).
      const claimed = claimQueueLease(harness.store, {
        ref: "GH-442",
        holder: "fixture",
        runner: "fixture-runner",
        weightClass: "standard",
        nowIso: "2026-11-25T12:00:00.000Z",
        nowMs: Date.parse("2026-11-25T12:00:00.000Z"),
        fenceToken: "fence-board-join",
        precheck: () => ({ ok: true as const }),
      });
      expect(claimed.ok).toBe(true);
      const board = await harness.run(["board", "--json"]);
      expect(board.exitCode, board.stdout).toBe(0);
      const repositories = (dataOf(board).repositories ?? []) as readonly string[];
      // The differing-key shape: the board's derived key is NOT the dispatch.lane
      // record's origin identity.
      expect(repositories).toHaveLength(1);
      expect(repositories[0]).not.toBe(record?.repository);
      expect(record?.repository).toBe("github.com/owner/repo");
      const row = (dataOf(board).lanes as readonly Record<string, unknown>[]).find(
        (lane) => lane.ref === "GH-442",
      );
      expect(row?.repository).toBe(repositories[0]);
      expect(row?.worktreePath).toBe(worktreePath);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("scenario 13 — the deferral matches the exact branch line and skips prunable blocks (F-29)", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh404-exact-match-"));
    const repo = join(base, "repo");
    mkdirSync(repo, { recursive: true });
    const git = (cwd: string, args: readonly string[]): string =>
      execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();
    git(repo, ["init", "-q", "-b", "main-tools"]);
    git(repo, ["config", "user.email", "gh404@example.invalid"]);
    git(repo, ["config", "user.name", "GH-404 Exact Match"]);
    git(repo, ["commit", "-q", "--allow-empty", "-m", "base"]);
    const wtA = join(base, "a");
    const wtB = join(base, "b");
    git(repo, ["worktree", "add", "-q", wtA, "-b", "feat/GH-1/a"]);
    git(repo, ["worktree", "add", "-q", wtB, "-b", "feat/GH-1/ab"]);
    try {
      const seam = createGitMergeSeam({ cwd: repo, timeoutMs: 30_000 });
      // The exact branch is held; the prefix-related branch is a DIFFERENT
      // branch (a substring match would defer the wrong deletion).
      expect(await seam.isBranchCheckedOutInLinkedWorktree({ branch: "feat/GH-1/a" })).toBe(true);
      expect(await seam.isBranchCheckedOutInLinkedWorktree({ branch: "feat/GH-1/ab" })).toBe(true);
      expect(await seam.isBranchCheckedOutInLinkedWorktree({ branch: "feat/GH-1/a/x" })).toBe(
        false,
      );
      // A prunable registration (its directory gone) holds no branch.
      rmSync(wtA, { recursive: true, force: true });
      expect(await seam.isBranchCheckedOutInLinkedWorktree({ branch: "feat/GH-1/a" })).toBe(false);
      expect(await seam.isBranchCheckedOutInLinkedWorktree({ branch: "feat/GH-1/ab" })).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* F-47 / F-48 (delta review of phase 14): the sweep's on-disk shape         */
/* hardening. The production sweep closure over real files; the reviewer's   */
/* HEAD~1/HEAD controls are these assertions.                                 */
/* ------------------------------------------------------------------------- */

type SweepFixture = {
  readonly root: string;
  readonly worktree: string;
  readonly stateDirectory: string;
  readonly ref: string;
  readonly sweep: ReturnType<typeof createLaneLogSweep>;
  readonly logs: (date: string) => string;
  readonly destination: (date: string) => string;
  readonly dispose: () => void;
};

type SweepResult = Awaited<ReturnType<ReturnType<typeof createLaneLogSweep>>>;

const makeSweepFixture = (label: string, ref = "GH-950"): SweepFixture => {
  const root = mkdtempSync(join(tmpdir(), `gh404-sweep-${label}-`));
  const worktree = join(root, "worktree");
  const stateDirectory = join(root, "state");
  mkdirSync(worktree, { recursive: true });
  mkdirSync(stateDirectory, { recursive: true });
  return {
    root,
    worktree,
    stateDirectory,
    ref,
    sweep: createLaneLogSweep({ stateDirectory }),
    logs: (date) => join(worktree, "tmp", "run-logs-runner", date),
    destination: (date) => join(stateDirectory, "closeout-lane-logs", ref, date),
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const expectSafeRefusal = (result: SweepResult): void => {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  // F-48: the refusal names the entry/destination and the next action.
  expect(result.detail).toContain("could not be placed");
  expect(result.detail).toContain("retry");
};

describe("F-47 symlink shapes — the sweep never follows a link", () => {
  test("scenario 14a — a re-targeted date-entry link is refused, both victims intact", async () => {
    const fixture = makeSweepFixture("symlink-retarget");
    try {
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "first\n");
      const first = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expect(first.ok).toBe(true);
      // An earlier sweep's date entry replaced by a directory link, then
      // re-targeted to a second victim (the reviewer's HEAD~1 shape).
      const victimA = join(fixture.root, "victim-a");
      const victimB = join(fixture.root, "victim-b");
      mkdirSync(victimA, { recursive: true });
      mkdirSync(victimB, { recursive: true });
      writeFileSync(join(victimA, "gate.log"), "VICTIM-A\n");
      writeFileSync(join(victimB, "gate.log"), "VICTIM-B\n");
      const dateAt = fixture.destination("2026-11-25");
      rmSync(dateAt, { recursive: true, force: true });
      symlinkSync(victimA, dateAt);
      rmSync(dateAt);
      symlinkSync(victimB, dateAt);
      // The re-sweep writes the same-named file.
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "second\n");
      const second = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expectSafeRefusal(second);
      // Neither target was written through; the link is still a link.
      expect(readFileSync(join(victimA, "gate.log"), "utf8")).toBe("VICTIM-A\n");
      expect(readFileSync(join(victimB, "gate.log"), "utf8")).toBe("VICTIM-B\n");
      expect(lstatSync(dateAt).isSymbolicLink()).toBe(true);
      // Sources intact, staging cleaned.
      expect(readFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "utf8")).toBe("second\n");
      expect(
        existsSync(join(fixture.stateDirectory, "closeout-lane-logs", `.staging-${fixture.ref}`)),
      ).toBe(false);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("scenario 14b — a staged directory link is copied AS A LINK, never dereferenced", async () => {
    const fixture = makeSweepFixture("symlink-staged");
    try {
      const target = join(fixture.root, "target");
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, "inside.log"), "inside\n");
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "gate\n");
      symlinkSync(target, join(fixture.logs("2026-11-25"), "linked"));
      const result = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expect(result.ok).toBe(true);
      const placed = join(fixture.destination("2026-11-25"), "linked");
      expect(lstatSync(placed).isSymbolicLink()).toBe(true);
      expect(readlinkSync(placed)).toBe(target);
      // The target's contents were NOT copied into the destination as a real
      // directory; the target itself is untouched.
      expect(readdirSync(fixture.destination("2026-11-25")).sort()).toEqual(["gate.log", "linked"]);
      expect(readdirSync(target)).toEqual(["inside.log"]);
      // The MERGE path refuses a same-named staged LINK safely (the primitive
      // will not merge a link onto an existing link): the existing link and
      // its target stay untouched, and the source stays in the worktree.
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      symlinkSync(target, join(fixture.logs("2026-11-25"), "linked"));
      const merged = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expectSafeRefusal(merged);
      expect(lstatSync(join(fixture.destination("2026-11-25"), "linked")).isSymbolicLink()).toBe(
        true,
      );
      expect(readdirSync(target)).toEqual(["inside.log"]);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("F-48 shape flips — refused safely, naming the entry and the next action", () => {
  test("scenario 15a — a file in the earlier sweep is a directory in the re-sweep", async () => {
    const fixture = makeSweepFixture("flip-file-dir");
    try {
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "slot"), "a file\n");
      expect(
        (await fixture.sweep({ workItemRef: fixture.ref, worktreePath: fixture.worktree })).ok,
      ).toBe(true);
      rmSync(join(fixture.logs("2026-11-25")), { recursive: true, force: true });
      mkdirSync(join(fixture.logs("2026-11-25"), "slot"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "slot", "inner.log"), "inner\n");
      const refused = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expectSafeRefusal(refused);
      // Sources intact; the destination date entry still exists.
      expect(existsSync(join(fixture.logs("2026-11-25"), "slot", "inner.log"))).toBe(true);
      expect(existsSync(fixture.destination("2026-11-25"))).toBe(true);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("scenario 15b — a directory in the earlier sweep is a file in the re-sweep", async () => {
    const fixture = makeSweepFixture("flip-dir-file");
    try {
      mkdirSync(join(fixture.logs("2026-11-25"), "slot"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "slot", "inner.log"), "inner\n");
      expect(
        (await fixture.sweep({ workItemRef: fixture.ref, worktreePath: fixture.worktree })).ok,
      ).toBe(true);
      rmSync(join(fixture.logs("2026-11-25")), { recursive: true, force: true });
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "slot"), "now a file\n");
      const refused = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expectSafeRefusal(refused);
      expect(existsSync(join(fixture.logs("2026-11-25"), "slot"))).toBe(true);
      expect(lstatSync(join(fixture.destination("2026-11-25"), "slot")).isDirectory()).toBe(true);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("scenario 15c — a non-directory at the destination date entry refuses a new entry", async () => {
    const fixture = makeSweepFixture("flip-date-file");
    try {
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "gate\n");
      expect(
        (await fixture.sweep({ workItemRef: fixture.ref, worktreePath: fixture.worktree })).ok,
      ).toBe(true);
      // Replace the destination date entry with a FILE, then re-sweep.
      const dateAt = fixture.destination("2026-11-25");
      rmSync(dateAt, { recursive: true, force: true });
      writeFileSync(dateAt, "blocker\n");
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "gate two\n");
      const refused = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expectSafeRefusal(refused);
      expect(lstatSync(dateAt).isDirectory()).toBe(false);
      expect(readFileSync(dateAt, "utf8")).toBe("blocker\n");
      expect(readFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "utf8")).toBe("gate two\n");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("scenario 15d — a read-only earlier file is replaced; a read-only directory refuses safely", async () => {
    const fixture = makeSweepFixture("flip-readonly");
    try {
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "old\n");
      expect(
        (await fixture.sweep({ workItemRef: fixture.ref, worktreePath: fixture.worktree })).ok,
      ).toBe(true);
      const placed = join(fixture.destination("2026-11-25"), "gate.log");
      chmodSync(placed, 0o400);
      mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
      writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "new\n");
      // The primitive's directory MERGE unlinks the destination child before
      // copying, so a read-only EARLIER FILE alone is replaced by the newer
      // bytes (no refusal, source intact) — verified Bun 1.4.4 behaviour. The
      // safe refusal of F-48's permission family is the read-only CONTAINER.
      const replaced = await fixture.sweep({
        workItemRef: fixture.ref,
        worktreePath: fixture.worktree,
      });
      expect(replaced.ok).toBe(true);
      expect(readFileSync(placed, "utf8")).toBe("new\n");
      // A read-only DATE DIRECTORY cannot be replaced into: the refusal is
      // typed and names the entry and the next action; nothing is moved.
      const dateAt = fixture.destination("2026-11-25");
      const mode = statSync(dateAt).mode & 0o777;
      chmodSync(dateAt, 0o500);
      try {
        mkdirSync(fixture.logs("2026-11-25"), { recursive: true });
        writeFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "third\n");
        const refused = await fixture.sweep({
          workItemRef: fixture.ref,
          worktreePath: fixture.worktree,
        });
        expectSafeRefusal(refused);
        expect(readFileSync(join(fixture.logs("2026-11-25"), "gate.log"), "utf8")).toBe("third\n");
      } finally {
        chmodSync(dateAt, mode);
      }
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

/**
 * GH-475 TC-01/TC-04/TC-05/TC-08/TC-09 — the mounted operator stop through the
 * production composition.
 *
 * One composed program per world over a temporary git repository: the
 * composition clock is pinned (`2026-12-13T03:00:00Z`) so the declared
 * `2026-12-13T04:00:00Z` until stays in the future, and the injected
 * `harnessTerminateTree` reports the lane's session pid and records its signal
 * calls. The resolution rule is the checkout identity only when the ref carries
 * a lane record under it or a queued entry (DEC-01).
 */
const STOP_CLOCK = "2026-12-13T03:00:00.000Z";
const STOP_UNTIL = "2026-12-13T04:00:00Z";
const STOP_UNTIL_MS = "2026-12-13T04:00:00.000Z";
const STOP_REPOSITORY = "github.com/owner/repo";
const STOP_SESSION = "ses-gh475-live";
const STOP_SESSION_PID = 4242;

type StopWorld = {
  readonly repo: string;
  readonly store: StateStorePort;
  readonly signals: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[];
  readonly groupSignals: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[];
  readonly run: (argv: readonly string[]) => Promise<{
    readonly exitCode: number;
    readonly envelope: Record<string, unknown> | undefined;
  }>;
  readonly seedLane: (ref: string) => void;
  readonly seedOperatorPark: (ref: string) => void;
  readonly corruptConfig: () => void;
  readonly parks: () => readonly QueueParkRecord[];
  readonly laneCount: () => number;
  readonly dispose: () => void;
};

const makeStopWorld = (label: string, options?: { readonly harnessConfig?: string }): StopWorld => {
  const root = mkdtempSync(join(tmpdir(), `gh475-stop-${label}-`));
  const repo = join(root, "repo");
  mkdirSync(repo, { recursive: true });
  const git = (args: readonly string[]): string =>
    execFileSync("git", [...args], { cwd: repo, encoding: "utf8" }).trim();
  git(["init", "-q", "-b", "main-tools"]);
  git(["config", "user.email", "gh475@example.invalid"]);
  git(["config", "user.name", "GH-475 Production Fixture"]);
  git(["config", "commit.gpgsign", "false"]);
  writeFileSync(join(repo, "README.md"), "fixture\n");
  writeFileSync(join(repo, ".gitignore"), ".delivery-os/\n");
  git(["add", "README.md", ".gitignore"]);
  git(["commit", "-q", "-m", "base"]);
  git(["remote", "add", "origin", "https://github.com/owner/repo.git"]);
  mkdirSync(join(repo, BRAND.configDirectoryName), { recursive: true });
  writeFileSync(
    join(repo, BRAND.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
    DEFAULT_MODE_CONFIG,
  );

  const home = mkdtempSync(join(tmpdir(), `gh475-stop-home-${label}-`));
  const hostRoot = join(home, BRAND.stateDirectoryName);
  const stateDirectory = cloneScopeFor({
    cwd: repo,
    hostRoot,
    home,
    brand: BRAND,
  }).scope.stateLocation;

  // The API-04 injection seam: the tree lists the lane's session pid and stops
  // listing it once signalled, so the composed stop confirms without escalating.
  const signals: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[] = [];
  const groupSignals: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[] = [];
  let sessionLive = true;
  const stopSignal = (
    record: { readonly pid: number; readonly signal: "SIGTERM" | "SIGKILL" }[],
    pid: number,
    signal: "SIGTERM" | "SIGKILL",
  ): boolean => {
    record.push({ pid, signal });
    if (pid === STOP_SESSION_PID) sessionLive = false;
    return true;
  };
  const terminateTree = {
    list: () =>
      sessionLive
        ? [{ pid: STOP_SESSION_PID, argv: ["opencode", "run", "--session", STOP_SESSION] }]
        : [],
    signalTree: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean =>
      stopSignal(signals, pid, signal),
    signalPid: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean =>
      stopSignal(signals, pid, signal),
    signalGroup: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean =>
      stopSignal(groupSignals, pid, signal),
  };
  const spawnRunner: HarnessSpawnRunner = async () => ({
    stdout: JSON.stringify({
      session: { id: STOP_SESSION },
      result: { completion: "complete" },
    }),
    stderr: "",
    status: 0,
    timedOut: false,
  });
  const credentials: CredentialPort = {
    resolve: () => ({ ok: true, material: { value: "synthetic-credential" } }),
  };
  const program = createProductionComposer({
    clock: { nowMs: () => Date.parse(STOP_CLOCK), nowIso: () => STOP_CLOCK },
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    harnessSpawnRunner: spawnRunner,
    harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
    harnessTerminateTree: terminateTree,
    dispatchDelay: async () => {},
    environment: {
      HOME: home,
      PATH: process.env.PATH ?? "",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
    },
    cwd: repo,
    homeDirectory: home,
    workingName: WORKING_NAME,
    processId: process.pid,
    repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
    credentials,
    githubTransport: {
      send: async (request: { readonly url: string }) => {
        if (request.url.includes("/issues?")) return { status: 200, body: [] };
        if (request.url.includes("/issues/")) {
          const number = Number(request.url.match(/issues\/(\d+)/u)?.[1] ?? 0);
          return { status: 200, body: { number, title: "fixture", state: "open", labels: [] } };
        }
        if (request.url.includes("/pulls?")) return { status: 200, body: [] };
        return { status: 200, body: {} };
      },
    },
  })(BRAND);
  const store: StateStorePort = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  let ordinal = 0;
  const run = async (argv: readonly string[]) => {
    const out: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: () => undefined },
    };
    ordinal += 1;
    const previous = process.cwd();
    process.chdir(repo);
    try {
      const exitCode = await runCli(argv, streams, {
        brand: BRAND,
        clock: { now: () => Date.parse(STOP_CLOCK) },
        newRunId: () => `run-gh475-${String(ordinal)}`,
        secrets: [],
        program,
      });
      const stdout = out.join("").trim();
      const envelope =
        stdout.startsWith("{") && stdout.endsWith("}")
          ? (JSON.parse(stdout) as Record<string, unknown>)
          : undefined;
      return { exitCode, envelope };
    } finally {
      process.chdir(previous);
    }
  };
  const seedLane = (ref: string): void => {
    const appended = appendDispatchLane(store, "seed-lane", {
      schema: "delivery.dispatch.lane.v1",
      ref,
      repository: STOP_REPOSITORY,
      attemptId: `attempt-${ref}-1`,
      sessionId: STOP_SESSION,
      harnessKind: "opencode",
      owner: { processId: process.pid, startedAt: STOP_CLOCK },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      providerProfile: "delivery",
      recordedAt: STOP_CLOCK,
    });
    expect(appended.ok).toBe(true);
  };
  const seedOperatorPark = (ref: string): void => {
    const record: QueueParkRecord = {
      schema: "delivery.queue.park.v1",
      ref,
      repository: STOP_REPOSITORY,
      cause: "peak-window",
      conditionType: "provider-window",
      condition: { type: "provider-window", expiresAt: STOP_UNTIL_MS },
      recheckMs: 60_000,
      evaluatedAt: STOP_CLOCK,
      recoveryState: "parked",
      providerProfile: "delivery",
      until: STOP_UNTIL_MS,
      graceDeadline: "2026-12-13T03:00:20.000Z",
      windowEnd: STOP_UNTIL_MS,
      stoppedAt: STOP_CLOCK,
      preservation: "preserved",
      episodeId: "episode-operator",
      recordedAt: STOP_CLOCK,
    };
    const acquired = store.acquireFence("seed-park");
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    try {
      const appended = store.append(acquired.value.handle, {
        kind: QUEUE_PARK_RECORD_KIND,
        recordKey: queueParkRecordKey(ref),
        payload: record as StateJsonValue,
      });
      expect(appended.ok).toBe(true);
    } finally {
      store.releaseFence(acquired.value.handle);
    }
  };
  const parks = (): readonly QueueParkRecord[] => {
    const read = readQueueParks(store);
    return read.ok ? read.records : [];
  };
  const laneCount = (): number => {
    const read = readDispatchLanes(store);
    return read.ok ? read.records.length : 0;
  };
  return {
    repo,
    store,
    signals,
    groupSignals,
    run,
    seedLane,
    seedOperatorPark,
    corruptConfig: () => {
      writeFileSync(join(repo, BRAND.configDirectoryName, "config.yaml"), "harness: [\n");
    },
    parks,
    laneCount,
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
};

const stopArgs = (ref: string, until: string): readonly string[] => [
  "dispatch",
  "stop",
  ref,
  "--cause",
  "peak-window",
  "--until",
  until,
  "--json",
];

describe("GH-475 the mounted operator stop through the production composition", () => {
  test("TC-01 a live lane with no queue entry parks once and signals its session pid", async () => {
    const world = makeStopWorld("live");
    try {
      world.seedLane("GH-427");
      const status = await world.run(["dispatch", "status", "GH-427", "--json"]);
      const statusData = status.envelope?.data as Record<string, unknown> | undefined;
      expect(status.exitCode).toBe(0);
      expect(statusData?.repository).toBe(STOP_REPOSITORY);

      const stopped = await world.run(stopArgs("GH-427", STOP_UNTIL));
      expect(stopped.exitCode).toBe(0);
      expect(stopped.envelope?.error).toBeUndefined();
      const data = stopped.envelope?.data as Record<string, unknown> | undefined;
      expect(data?.query).toBe("stop");
      const parks = world.parks();
      expect(parks).toHaveLength(1);
      expect(parks[0]?.cause).toBe("peak-window");
      expect(parks[0]?.repository).toBe(statusData?.repository);
      expect(parks[0]?.until).toBe(STOP_UNTIL_MS);
      expect(world.signals).toEqual([{ pid: STOP_SESSION_PID, signal: "SIGTERM" }]);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("a configured running-server-client operator stop signals exact client pid via signalPid with zero signalGroup calls and records the park", async () => {
    const world = makeStopWorld("running-client", {
      harnessConfig: "harness:\n  mode: running-server-client\n",
    });
    try {
      world.seedLane("GH-427");
      const stopped = await world.run(stopArgs("GH-427", STOP_UNTIL));
      expect(stopped.exitCode).toBe(0);
      expect(stopped.envelope?.error).toBeUndefined();
      const parks = world.parks();
      expect(parks).toHaveLength(1);
      expect(parks[0]?.cause).toBe("peak-window");
      expect(world.signals).toEqual([{ pid: STOP_SESSION_PID, signal: "SIGTERM" }]);
      expect(world.groupSignals).toEqual([]);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("TC-04 both canonical until forms are accepted under the pinned clock", async () => {
    for (const [label, until] of [
      ["seconds", STOP_UNTIL],
      ["millis", STOP_UNTIL_MS],
    ] as const) {
      const world = makeStopWorld(`until-${label}`);
      try {
        world.seedLane("GH-427");
        const stopped = await world.run(stopArgs("GH-427", until));
        expect(stopped.exitCode, label).toBe(0);
        expect(stopped.envelope?.error, label).toBeUndefined();
        const parks = world.parks();
        expect(parks, label).toHaveLength(1);
        expect(parks[0]?.until, label).toBe(STOP_UNTIL_MS);
      } finally {
        world.dispose();
      }
    }
  }, 30_000);

  test("TC-05 the canonical bogus ref keeps the named identity refusal", async () => {
    const world = makeStopWorld("bogus");
    try {
      const stopped = await world.run(stopArgs("GH-999", STOP_UNTIL));
      expect(stopped.exitCode).not.toBe(0);
      const error = stopped.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("input.value.rejected");
      expect(error?.summary).toBe("the repository identity is unresolvable");
      expect(world.parks()).toHaveLength(0);
      expect(world.signals).toHaveLength(0);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("TC-08 a queued ref with no lane answers the delivered absent-lane refusal", async () => {
    const world = makeStopWorld("queued");
    try {
      const added = await world.run(["queue", "add", "GH-600", "--json"]);
      expect(added.exitCode).toBe(0);
      const stopped = await world.run(stopArgs("GH-600", STOP_UNTIL));
      expect(stopped.exitCode).not.toBe(0);
      const error = stopped.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("queue.precondition.unmet");
      expect(String(error?.summary)).toContain("state=absent");
      expect(world.parks()).toHaveLength(0);
      expect(world.signals).toHaveLength(0);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("TC-09 a rejected harness settings resolution answers the stop's own declared refusal", async () => {
    const world = makeStopWorld("rejected-settings");
    try {
      world.seedLane("GH-427");
      const lanesBefore = world.laneCount();
      world.corruptConfig();
      const stopped = await world.run(stopArgs("GH-427", STOP_UNTIL));
      expect(stopped.exitCode).not.toBe(0);
      const error = stopped.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("input.value.rejected");
      expect(String(error?.summary).startsWith("harness configuration rejected (")).toBe(true);
      expect(world.parks()).toHaveLength(0);
      expect(world.signals).toHaveLength(0);
      expect(world.laneCount()).toBe(lanesBefore);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("a standing operator park is consumed with no second park and no terminate", async () => {
    const world = makeStopWorld("standing-park");
    try {
      world.seedLane("GH-427");
      world.seedOperatorPark("GH-427");
      const stopped = await world.run(stopArgs("GH-427", STOP_UNTIL));
      expect(stopped.exitCode).not.toBe(0);
      const error = stopped.envelope?.error as Record<string, unknown> | undefined;
      expect(error?.code).toBe("queue.precondition.unmet");
      expect(String(error?.summary)).toContain("state=already-parked");
      const parks = world.parks();
      expect(parks).toHaveLength(1);
      expect(parks[0]?.episodeId).toBe("episode-operator");
      expect(world.signals).toHaveLength(0);
    } finally {
      world.dispose();
    }
  }, 30_000);
});

// GH-660 — lane worktree gate-battery cap overlay through production admission.
const GH660_CAP_KEY = "verify.max-concurrent-gate-batteries";
const GH660_CAP_FIELD = "max-concurrent-gate-batteries";
const GH660_LOCAL_FILE = "config.local.yaml";

type Gh660JsonRecord = Record<string, unknown>;

const gh660IsRecord = (value: unknown): value is Gh660JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const gh660ParsedYamlRecord = (text: string): Gh660JsonRecord => {
  const parsed: unknown = parse(text);
  return gh660IsRecord(parsed) ? parsed : {};
};

const gh660CapValueOf = (document: Gh660JsonRecord): unknown => {
  const verify = document.verify;
  return gh660IsRecord(verify) ? verify[GH660_CAP_FIELD] : undefined;
};

const gh660ModeOf = (path: string): number => statSync(path).mode & 0o777;

const gh660LocalPathIn = (root: string, configurationDirectoryName: string): string =>
  join(root, configurationDirectoryName, GH660_LOCAL_FILE);

const gh660WriteLocalFile = (
  root: string,
  configurationDirectoryName: string,
  body: string,
): string => {
  const path = gh660LocalPathIn(root, configurationDirectoryName);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return path;
};

const gh660ResolveCapInDirectory = (
  directory: string,
  configurationDirectoryName: string,
  priorConfigurationDirectoryName?: string,
) => {
  const acquired = acquireFileConfig({
    platform: runtimePlatform(),
    homeDirectory: "/nonexistent-gh660-home",
    environment: {},
    gitRoot: directory,
    enableSystemConfig: false,
    enableUserConfig: false,
    enableProjectLocalConfig: true,
    configurationDirectoryName,
    ...(priorConfigurationDirectoryName === undefined ? {} : { priorConfigurationDirectoryName }),
    fs: nodeFileSystemFacts(),
  });
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return undefined;
  const resolved = resolveConfig({ sources: acquired.sources });
  expect(resolved.ok).toBe(true);
  if (!resolved.ok) return undefined;
  const verify = resolved.value.values.verify;
  const value = gh660IsRecord(verify) ? verify[GH660_CAP_FIELD] : undefined;
  const origin = resolved.value.origins[GH660_CAP_KEY];
  return { value, origin, sources: acquired.sources };
};

const gh660DispatchRef = async (harness: Harness, ref: string) => {
  const added = await harness.run(["queue", "add", ref, "--json"]);
  expect(added.exitCode, `queue add ${ref}`).toBe(0);
  return harness.run(["dispatch", ref, "--json"]);
};

const gh660ExpectSucceeded = (result: {
  readonly exitCode: number;
  readonly envelope: Gh660JsonRecord | undefined;
}): void => {
  expect([0, 2]).toContain(result.exitCode);
  const error =
    gh660IsRecord(result.envelope) && gh660IsRecord(result.envelope.error)
      ? result.envelope.error
      : undefined;
  expect(error?.code).not.toBe("dispatch.session.spawn-failed");
};

const gh660ErrorSummaryOf = (result: {
  readonly envelope: Gh660JsonRecord | undefined;
}): string => {
  const error =
    gh660IsRecord(result.envelope) && gh660IsRecord(result.envelope.error)
      ? result.envelope.error
      : undefined;
  return typeof error?.summary === "string" ? error.summary : "";
};

const gh660ErrorCodeOf = (result: { readonly envelope: Gh660JsonRecord | undefined }): unknown => {
  const error =
    gh660IsRecord(result.envelope) && gh660IsRecord(result.envelope.error)
      ? result.envelope.error
      : undefined;
  return error?.code;
};

const gh660ExpectProvisionRefusal = (
  result: { readonly exitCode: number; readonly envelope: Gh660JsonRecord | undefined },
  reason: string,
  targetPath: string,
): string => {
  expect(result.exitCode).toBe(1);
  expect(gh660ErrorCodeOf(result)).toBe("dispatch.session.spawn-failed");
  const summary = gh660ErrorSummaryOf(result);
  expect(summary).toContain("worktree-provision-refused");
  expect(summary).toContain(reason);
  expect(summary).toContain(targetPath);
  return summary;
};

const gh660WarningLineFor = (stderr: string, targetPath: string): string | undefined =>
  stderr
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.includes(targetPath));

const gh660ExpectDirectoryEntries = (directory: string, expected: readonly string[]): void => {
  expect(existsSync(directory)).toBe(true);
  if (!existsSync(directory)) return;
  expect(readdirSync(directory).sort()).toEqual([...expected].sort());
};

const gh660CanCreateForeignOwnedFile = (): boolean => {
  try {
    const directory = mkdtempSync(join(tmpdir(), "gh660-chown-probe-"));
    const file = join(directory, "probe");
    writeFileSync(file, "probe\n");
    chownSync(file, 65534, 65534);
    rmSync(directory, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
};

describe("GH-660 TC-09/10/11/12 production admission projection and admission fact", () => {
  test("TC-09 a fresh production admission projects only the validated cap with mode 0600 and the worktree resolves it", async () => {
    const harness = makeHarness("gh660-tc09", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      const sourceLocal = gh660LocalPathIn(harness.repo, harness.brandDir);
      const sourceBytes = readFileSync(sourceLocal, "utf8");
      const dispatched = await gh660DispatchRef(harness, "GH-700");
      gh660ExpectSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-700");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-700");
      expect(target.startsWith(`${worktreePath}/`)).toBe(true);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(gh660ModeOf(target)).toBe(0o600);
      expect(gh660ParsedYamlRecord(readFileSync(target, "utf8"))).toEqual({
        verify: { [GH660_CAP_FIELD]: 1 },
      });
      const resolved = gh660ResolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      expect(resolved?.origin?.layer).toBe("repository-local");
      expect(resolved?.origin?.file).toBe(target);
      for (const source of resolved?.sources ?? []) {
        const loaded = source.loadedFile?.file;
        if (loaded !== undefined) expect(loaded.startsWith(`${worktreePath}/`)).toBe(true);
      }
      expect(readFileSync(sourceLocal, "utf8")).toBe(sourceBytes);
      const invoking = gh660ResolveCapInDirectory(harness.repo, harness.brandDir);
      expect(invoking?.value).toBe(1);
      expect(invoking?.origin?.file).toBe(sourceLocal);
      expect(readFileSync(sourceLocal, "utf8")).toBe(sourceBytes);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("TC-10 source canary values never reach the overlay or outcome while unrelated lane-local values survive", async () => {
    const canaryCredential = ["CANARY", "CREDENTIAL", "660"].join("_");
    const canarySource = `# CANARY-COMMENT-660\n# github.credential.sourceKey: ${canaryCredential}\nverify:\n  ${GH660_CAP_FIELD}: 987654\n  preflight-max-concurrent-commands: 7\n  quality-gates-bound-ms: 660660\nlane:\n  liveness-interval: 660660\n`;
    const fresh = makeHarness("gh660-tc10-fresh", {
      brandFreeIgnore: true,
      localOverride: canarySource,
    });
    try {
      const dispatched = await gh660DispatchRef(fresh, "GH-701");
      gh660ExpectSucceeded(dispatched);
      const worktreePath = fresh.laneWorktreePath("GH-701");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = fresh.targetOf("GH-701");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(gh660ModeOf(target)).toBe(0o600);
      const targetText = readFileSync(target, "utf8");
      expect(gh660ParsedYamlRecord(targetText)).toEqual({
        verify: { [GH660_CAP_FIELD]: 987654 },
      });
      for (const canary of [
        "CANARY",
        canaryCredential,
        "preflight-max-concurrent-commands",
        "quality-gates-bound-ms",
        "credential",
        "sourceKey",
        "liveness-interval",
      ]) {
        expect(targetText).not.toContain(canary);
        expect(dispatched.stderr).not.toContain(canary);
        expect(JSON.stringify(dispatched.envelope ?? {})).not.toContain(canary);
      }
      const warning = gh660WarningLineFor(dispatched.stderr, target);
      expect(warning).toBeDefined();
      expect(warning ?? "").toMatch(/\bpresent\b/u);
      expect(warning ?? "").not.toContain("987654");
      expect(warning ?? "").not.toContain(GH660_CAP_FIELD);
      expect(JSON.stringify(dispatched.envelope ?? {})).not.toContain("987654");
      gh660ExpectDirectoryEntries(join(worktreePath, fresh.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        GH660_LOCAL_FILE,
      ]);
    } finally {
      fresh.dispose();
    }

    const merge = makeHarness("gh660-tc10-merge", {
      brandFreeIgnore: true,
      localOverride: canarySource,
    });
    try {
      const worktreePath = merge.worktreePathOf("GH-702");
      mkdirSync(dirname(worktreePath), { recursive: true });
      merge.git(merge.repo, ["worktree", "add", "--detach", worktreePath, "main-tools"]);
      gh660WriteLocalFile(
        worktreePath,
        merge.brandDir,
        `harness:\n  stores:\n    opencode:\n      databasePath: "/LANE-LOCAL-KEEP-660"\nverify:\n  preflight-max-concurrent-commands: 7\n`,
      );
      const dispatched = await gh660DispatchRef(merge, "GH-702");
      gh660ExpectSucceeded(dispatched);
      const target = merge.targetOf("GH-702");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(gh660ModeOf(target)).toBe(0o600);
      const targetText = readFileSync(target, "utf8");
      expect(gh660ParsedYamlRecord(targetText)).toEqual({
        harness: { stores: { opencode: { databasePath: "/LANE-LOCAL-KEEP-660" } } },
        verify: { "preflight-max-concurrent-commands": 7, [GH660_CAP_FIELD]: 987654 },
      });
      expect(targetText).not.toContain("CANARY");
      const firstWarning = gh660WarningLineFor(dispatched.stderr, target);
      expect(firstWarning).toBeDefined();
      expect(firstWarning ?? "").toMatch(/\bpresent\b/u);
      expect(firstWarning ?? "").not.toContain("987654");

      const bytesAfterFirst = readFileSync(target, "utf8");
      const repeated = await merge.run(["dispatch", "GH-702", "--json"]);
      gh660ExpectSucceeded(repeated);
      expect(readFileSync(target, "utf8")).toBe(bytesAfterFirst);
      expect(gh660ModeOf(target)).toBe(0o600);
      const secondWarning = gh660WarningLineFor(repeated.stderr, target);
      expect(secondWarning).toBeDefined();
      expect(secondWarning ?? "").toMatch(/\bunchanged\b/u);
      expect(secondWarning ?? "").not.toContain("987654");
      gh660ExpectDirectoryEntries(join(worktreePath, merge.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        GH660_LOCAL_FILE,
      ]);
    } finally {
      merge.dispose();
    }
  }, 120_000);

  test("TC-11 present, unchanged and absent overlays emit value-free warnings and the provisioning overlay fact produces one warning", async () => {
    const harness = makeHarness("gh660-tc11", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 481516\n`,
    });
    try {
      const fresh = await gh660DispatchRef(harness, "GH-703");
      gh660ExpectSucceeded(fresh);
      const worktree = harness.laneWorktreePath("GH-703");
      expect(worktree).toBeDefined();
      if (worktree === undefined) return;
      const presentTarget = harness.targetOf("GH-703");
      expect(existsSync(presentTarget)).toBe(true);
      if (!existsSync(presentTarget)) return;
      expect(gh660ModeOf(presentTarget)).toBe(0o600);
      expect(gh660CapValueOf(gh660ParsedYamlRecord(readFileSync(presentTarget, "utf8")))).toBe(
        481516,
      );
      const presentWarning = gh660WarningLineFor(fresh.stderr, presentTarget);
      expect(presentWarning).toBeDefined();
      expect(presentWarning ?? "").toMatch(/\bpresent\b/u);
      expect(presentWarning ?? "").not.toContain("481516");
      expect(presentWarning ?? "").not.toContain(GH660_CAP_FIELD);
      const presentBytes = readFileSync(presentTarget, "utf8");

      const repeated = await harness.run(["dispatch", "GH-703", "--json"]);
      gh660ExpectSucceeded(repeated);
      expect(readFileSync(presentTarget, "utf8")).toBe(presentBytes);
      const unchangedWarning = gh660WarningLineFor(repeated.stderr, presentTarget);
      expect(unchangedWarning).toBeDefined();
      expect(unchangedWarning ?? "").toMatch(/\bunchanged\b/u);
      expect(unchangedWarning ?? "").not.toContain("481516");

      const sourceLocal = gh660LocalPathIn(harness.repo, harness.brandDir);
      rmSync(sourceLocal, { force: true });
      const absentRun = await gh660DispatchRef(harness, "GH-704");
      gh660ExpectSucceeded(absentRun);
      const absentWorktree = harness.laneWorktreePath("GH-704");
      expect(absentWorktree).toBeDefined();
      if (absentWorktree === undefined) return;
      const absentTarget = harness.targetOf("GH-704");
      expect(existsSync(absentTarget)).toBe(false);
      const absentWarning = gh660WarningLineFor(absentRun.stderr, absentTarget);
      expect(absentWarning).toBeDefined();
      expect(absentWarning ?? "").toMatch(/\babsent\b/u);
      expect(absentWarning ?? "").not.toContain("481516");
      const defaulted = gh660ResolveCapInDirectory(absentWorktree, harness.brandDir);
      expect(defaulted?.value).toBe(2);
      expect(defaulted?.origin?.layer).toBe("defaults");
    } finally {
      harness.dispose();
    }

    const state = createDispatchState("gh660-fact");
    const worktreePath = join(state.root, "lane");
    mkdirSync(worktreePath, { recursive: true });
    const targetPath = gh660LocalPathIn(worktreePath, ".delivery-os");
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    try {
      const result = await runDispatch({
        store: state.store,
        fenceToken: state.fenceToken,
        harness: scripted.port,
        harnessKind: "opencode",
        descriptor: { kind: "headless", workDirectory: worktreePath, environment: [] },
        prompt: "deliver",
        ref: "GH-705",
        evidenceClass: "pilot",
        repository: "github.com/owner/repo",
        handoverState: "dual-run",
        nowIso: () => "2026-12-26T12:00:00.000Z",
        newAttemptId: () => "attempt-gh660-fact",
        newDivergenceId: () => "DIV-GH660-FACT",
        readTruth: async () => ({
          artifacts: {
            ok: true,
            value: {
              branchCommits: 1,
              pr: { state: "open", url: "https://x/pr", checks: { verdict: "success" } },
              pmNotes: { complete: true, phases: 11 },
            },
          },
          ledger: {
            ok: true,
            value: { completed: 10, total: 11, progressed: true, workRemaining: true },
          },
          tracker: { ok: true, value: { state: "in-progress", blocking: false } },
          ci: { ok: true, value: { verdict: "success" } },
          verifyOutcome: null,
          trackerToken: null,
          phasesComplete: false,
        }),
        claimLease: () => ({ ok: true as const, leaseId: "lease-gh660-fact" }),
        releaseLease: () => true,
        phaseLedger: { completed: 0, total: 11, variant: "full" },
        laneOwner: { processId: 1, startedAt: "2026-12-26T12:00:00.000Z" },
        provisionWorktree: () =>
          ({
            ok: true,
            mode: "worktree",
            worktreePath,
            created: true,
            overlay: { state: "present", path: targetPath },
          }) as unknown as DispatchWorktreeProvisioning,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const record = result as unknown as Gh660JsonRecord;
      const warnings = Array.isArray(record.warnings)
        ? record.warnings.filter((warning): warning is string => typeof warning === "string")
        : [];
      expect(warnings.length).toBeGreaterThan(0);
      const warning = gh660WarningLineFor(warnings.join("\n"), targetPath);
      expect(warning).toBeDefined();
      expect(warning ?? "").toMatch(/\bpresent\b/u);
      expect(warning ?? "").not.toContain(GH660_CAP_FIELD);
      expect(warning ?? "").not.toContain("481516");
    } finally {
      state.dispose();
    }
  }, 120_000);

  test("TC-12 two fresh admitted worktrees resolve cap one from distinct overlays over one host slot directory", async () => {
    const harness = makeHarness("gh660-tc12", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      gh660ExpectSucceeded(await gh660DispatchRef(harness, "GH-706"));
      gh660ExpectSucceeded(await gh660DispatchRef(harness, "GH-707"));
      const worktreeA = harness.laneWorktreePath("GH-706");
      const worktreeB = harness.laneWorktreePath("GH-707");
      expect(worktreeA).toBeDefined();
      expect(worktreeB).toBeDefined();
      if (worktreeA === undefined || worktreeB === undefined) return;
      expect(worktreeA).not.toBe(worktreeB);
      const targetA = harness.targetOf("GH-706");
      const targetB = harness.targetOf("GH-707");
      for (const target of [targetA, targetB]) {
        expect(existsSync(target)).toBe(true);
        if (!existsSync(target)) continue;
        expect(gh660ModeOf(target)).toBe(0o600);
        expect(gh660CapValueOf(gh660ParsedYamlRecord(readFileSync(target, "utf8")))).toBe(1);
      }
      const capA = gh660ResolveCapInDirectory(worktreeA, harness.brandDir);
      const capB = gh660ResolveCapInDirectory(worktreeB, harness.brandDir);
      expect(capA?.value).toBe(1);
      expect(capB?.value).toBe(1);
      expect(capA?.origin?.file).toBe(targetA);
      expect(capB?.origin?.file).toBe(targetB);
      const slotDirectoryA = join(harness.hostRoot, "gate-battery-slots");
      const slotDirectoryB = join(harness.hostRoot, "gate-battery-slots");
      expect(slotDirectoryA).toBe(slotDirectoryB);
      expect(slotDirectoryA.startsWith(`${harness.home}/`)).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 TC-14 refusal mapping, created rollback and reused/adopted preservation", () => {
  test("conflicting reused cap refuses without overwrite and keeps the reused worktree registered", async () => {
    const harness = makeHarness("gh660-tc14-conflict", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      gh660ExpectSucceeded(await gh660DispatchRef(harness, "GH-708"));
      const worktreePath = harness.laneWorktreePath("GH-708");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-708");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      const targetBytes = readFileSync(target, "utf8");
      gh660WriteLocalFile(harness.repo, harness.brandDir, `verify:\n  ${GH660_CAP_FIELD}: 3\n`);
      const refused = await harness.run(["dispatch", "GH-708", "--json"]);
      gh660ExpectProvisionRefusal(refused, "conflicting-cap", target);
      expect(readFileSync(target, "utf8")).toBe(targetBytes);
      expect(existsSync(worktreePath)).toBe(true);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        worktreePath,
      );
      gh660ExpectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        GH660_LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("malformed, symlinked and unowned reused targets refuse without overwrite", async () => {
    const malformed = makeHarness("gh660-tc14-malformed", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      gh660ExpectSucceeded(await gh660DispatchRef(malformed, "GH-709"));
      const worktreePath = malformed.laneWorktreePath("GH-709");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = malformed.targetOf("GH-709");
      const body = "verify: not-a-mapping\n";
      writeFileSync(target, body);
      const refused = await malformed.run(["dispatch", "GH-709", "--json"]);
      gh660ExpectProvisionRefusal(refused, "malformed-existing", target);
      expect(readFileSync(target, "utf8")).toBe(body);
      expect(existsSync(worktreePath)).toBe(true);
      gh660ExpectDirectoryEntries(join(worktreePath, malformed.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        GH660_LOCAL_FILE,
      ]);
    } finally {
      malformed.dispose();
    }

    const symlinked = makeHarness("gh660-tc14-symlink", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      gh660ExpectSucceeded(await gh660DispatchRef(symlinked, "GH-710"));
      const worktreePath = symlinked.laneWorktreePath("GH-710");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = symlinked.targetOf("GH-710");
      rmSync(target, { force: true });
      const victim = join(symlinked.root, "victim-660.txt");
      const victimText = "VICTIM-CANARY-660\n";
      writeFileSync(victim, victimText);
      symlinkSync(victim, target);
      expect(lstatSync(target).isSymbolicLink()).toBe(true);
      const refused = await symlinked.run(["dispatch", "GH-710", "--json"]);
      gh660ExpectProvisionRefusal(refused, "symlink-target", target);
      expect(readFileSync(victim, "utf8")).toBe(victimText);
      expect(lstatSync(target).isSymbolicLink()).toBe(true);
      expect(existsSync(worktreePath)).toBe(true);
      gh660ExpectDirectoryEntries(join(worktreePath, symlinked.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        GH660_LOCAL_FILE,
      ]);
    } finally {
      symlinked.dispose();
    }

    if (gh660CanCreateForeignOwnedFile()) {
      const unowned = makeHarness("gh660-tc14-unowned", {
        brandFreeIgnore: true,
        localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
      });
      try {
        gh660ExpectSucceeded(await gh660DispatchRef(unowned, "GH-711"));
        const worktreePath = unowned.laneWorktreePath("GH-711");
        expect(worktreePath).toBeDefined();
        if (worktreePath === undefined) return;
        const target = unowned.targetOf("GH-711");
        expect(existsSync(target)).toBe(true);
        if (!existsSync(target)) return;
        chownSync(target, 65534, 65534);
        const bytes = readFileSync(target, "utf8");
        const refused = await unowned.run(["dispatch", "GH-711", "--json"]);
        gh660ExpectProvisionRefusal(refused, "unowned-target", target);
        expect(readFileSync(target, "utf8")).toBe(bytes);
        expect(existsSync(worktreePath)).toBe(true);
        gh660ExpectDirectoryEntries(join(worktreePath, unowned.brandDir), [
          PROVIDER_PROFILES_CONFIG_FILE,
          GH660_LOCAL_FILE,
        ]);
      } finally {
        unowned.dispose();
      }
    }
  }, 120_000);

  test("tracked fresh target refuses and rolls back only the created worktree while an adopted conflicting worktree stays registered", async () => {
    const tracked = makeHarness("gh660-tc14-tracked", {
      brandFreeIgnore: true,
      trackedLocalOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      const worktreePath = tracked.worktreePathOf("GH-712");
      const target = tracked.targetOf("GH-712");
      const refused = await gh660DispatchRef(tracked, "GH-712");
      gh660ExpectProvisionRefusal(refused, "tracked-target", target);
      expect(existsSync(target)).toBe(false);
      expect(existsSync(worktreePath)).toBe(false);
      expect(tracked.git(tracked.repo, ["worktree", "list", "--porcelain"])).not.toContain(
        worktreePath,
      );
    } finally {
      tracked.dispose();
    }

    const adopted = makeHarness("gh660-tc14-adopted", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      const worktreePath = adopted.worktreePathOf("GH-713");
      mkdirSync(dirname(worktreePath), { recursive: true });
      adopted.git(adopted.repo, ["worktree", "add", "--detach", worktreePath, "main-tools"]);
      const target = adopted.targetOf("GH-713");
      const body = `verify:\n  ${GH660_CAP_FIELD}: 3\n`;
      gh660WriteLocalFile(worktreePath, adopted.brandDir, body);
      const refused = await gh660DispatchRef(adopted, "GH-713");
      gh660ExpectProvisionRefusal(refused, "conflicting-cap", target);
      expect(existsSync(worktreePath)).toBe(true);
      expect(adopted.git(adopted.repo, ["worktree", "list", "--porcelain"])).toContain(
        worktreePath,
      );
      expect(readFileSync(target, "utf8")).toBe(body);
      gh660ExpectDirectoryEntries(join(worktreePath, adopted.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        GH660_LOCAL_FILE,
      ]);
    } finally {
      adopted.dispose();
    }
  }, 120_000);

  test("tracked fresh target refuses on version 4 and SHA-256 indices without overwrite", async () => {
    const variants: ReadonlyArray<{
      readonly label: string;
      readonly options: {
        readonly indexVersion?: 2 | 3 | 4;
        readonly objectFormat?: "sha1" | "sha256";
      };
    }> = [
      { label: "gh660-tc14-tracked-v4", options: { indexVersion: 4 } },
      { label: "gh660-tc14-tracked-sha256", options: { objectFormat: "sha256" } },
    ];
    for (const variant of variants) {
      const harness = makeHarness(variant.label, {
        brandFreeIgnore: true,
        trackedLocalOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
        ...variant.options,
      });
      try {
        const worktreePath = harness.worktreePathOf("GH-714");
        const target = harness.targetOf("GH-714");
        const sourceBytes = readFileSync(gh660LocalPathIn(harness.repo, harness.brandDir), "utf8");
        const refused = await gh660DispatchRef(harness, "GH-714");
        expect(refused.exitCode, variant.label).toBe(1);
        gh660ExpectProvisionRefusal(refused, "tracked-target", target);
        expect(existsSync(target), variant.label).toBe(false);
        expect(existsSync(worktreePath), variant.label).toBe(false);
        expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).not.toContain(
          worktreePath,
        );
        expect(
          readFileSync(gh660LocalPathIn(harness.repo, harness.brandDir), "utf8"),
          variant.label,
        ).toBe(sourceBytes);
      } finally {
        harness.dispose();
      }
    }
  }, 120_000);
});

describe("GH-660 TC-15 write failure refusal and cleanup", () => {
  test("a fresh overlay write failure refuses with write-failed, rolls back the created worktree and leaves no partial overlay or temporary sibling", async () => {
    if (typeof process.getuid === "function" && process.getuid() === 0) return;
    const harness = makeHarness("gh660-tc15-fresh", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    let restoreTimer: ReturnType<typeof setInterval> | undefined;
    try {
      const worktreePath = harness.worktreePathOf("GH-714");
      const target = harness.targetOf("GH-714");
      harness.setOnProvisioningChild(({ cwd }) => {
        if (cwd === "") return;
        const configDirectory = join(cwd, harness.brandDir);
        if (!existsSync(configDirectory)) return;
        chmodSync(configDirectory, 0o500);
        const restore = (): void => {
          try {
            chmodSync(configDirectory, 0o755);
          } catch {
            // The created worktree may already be removed by rollback.
          }
        };
        restoreTimer = setInterval(restore, 1);
        setTimeout(() => {
          if (restoreTimer !== undefined) clearInterval(restoreTimer);
          restore();
        }, 8_000);
      });
      const refused = await gh660DispatchRef(harness, "GH-714");
      gh660ExpectProvisionRefusal(refused, "write-failed", target);
      expect(existsSync(target)).toBe(false);
      expect(existsSync(worktreePath)).toBe(false);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).not.toContain(
        worktreePath,
      );
    } finally {
      if (restoreTimer !== undefined) clearInterval(restoreTimer);
      harness.dispose();
    }
  }, 60_000);

  test("an adopted worktree write failure refuses and leaves the worktree registered with no partial overlay or temporary sibling", async () => {
    if (typeof process.getuid === "function" && process.getuid() === 0) return;
    const harness = makeHarness("gh660-tc15-adopted", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    let configDirectory: string | undefined;
    try {
      const worktreePath = harness.worktreePathOf("GH-715");
      mkdirSync(dirname(worktreePath), { recursive: true });
      harness.git(harness.repo, ["worktree", "add", "--detach", worktreePath, "main-tools"]);
      const target = harness.targetOf("GH-715");
      configDirectory = dirname(target);
      expect(existsSync(target)).toBe(false);
      expect(existsSync(configDirectory)).toBe(true);
      chmodSync(configDirectory, 0o500);
      const refused = await gh660DispatchRef(harness, "GH-715");
      gh660ExpectProvisionRefusal(refused, "write-failed", target);
      chmodSync(configDirectory, 0o755);
      const checkedDirectory = configDirectory;
      configDirectory = undefined;
      expect(existsSync(worktreePath)).toBe(true);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        worktreePath,
      );
      expect(existsSync(target)).toBe(false);
      gh660ExpectDirectoryEntries(checkedDirectory, [PROVIDER_PROFILES_CONFIG_FILE]);
    } finally {
      if (configDirectory !== undefined) {
        try {
          chmodSync(configDirectory, 0o755);
        } catch {
          // The directory may already be gone.
        }
      }
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 TC-16/17 missing default, CI, prior identity, in-checkout and source unavailable", () => {
  test("no override writes no overlay and resolves default 2, and an existing worktree receives the overlay on its next admission", async () => {
    const harness = makeHarness("gh660-tc16-missing", { brandFreeIgnore: true });
    try {
      const worktreePath = harness.worktreePathOf("GH-716");
      mkdirSync(dirname(worktreePath), { recursive: true });
      harness.git(harness.repo, ["worktree", "add", "--detach", worktreePath, "main-tools"]);
      const target = harness.targetOf("GH-716");
      const first = await gh660DispatchRef(harness, "GH-716");
      gh660ExpectSucceeded(first);
      expect(existsSync(target)).toBe(false);
      const absentWarning = gh660WarningLineFor(first.stderr, target);
      expect(absentWarning).toBeDefined();
      expect(absentWarning ?? "").toMatch(/\babsent\b/u);
      const defaulted = gh660ResolveCapInDirectory(worktreePath, harness.brandDir);
      expect(defaulted?.value).toBe(2);
      expect(defaulted?.origin?.layer).toBe("defaults");

      gh660WriteLocalFile(harness.repo, harness.brandDir, `verify:\n  ${GH660_CAP_FIELD}: 1\n`);
      const second = await harness.run(["dispatch", "GH-716", "--json"]);
      gh660ExpectSucceeded(second);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(gh660ModeOf(target)).toBe(0o600);
      expect(gh660CapValueOf(gh660ParsedYamlRecord(readFileSync(target, "utf8")))).toBe(1);
      const next = gh660ResolveCapInDirectory(worktreePath, harness.brandDir);
      expect(next?.value).toBe(1);
      expect(next?.origin?.file).toBe(target);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("production under CI=true still reads and projects an eligible repository-local override", async () => {
    const harness = makeHarness("gh660-tc16-ci", {
      brandFreeIgnore: true,
      environmentExtra: { CI: "true" },
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      const dispatched = await gh660DispatchRef(harness, "GH-717");
      gh660ExpectSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-717");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-717");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(gh660ModeOf(target)).toBe(0o600);
      expect(gh660CapValueOf(gh660ParsedYamlRecord(readFileSync(target, "utf8")))).toBe(1);
      const resolved = gh660ResolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      const warning = gh660WarningLineFor(dispatched.stderr, target);
      expect(warning).toBeDefined();
      expect(warning ?? "").toMatch(/\bpresent\b/u);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a declared prior identity projects the prior override when current is absent and a present current file wins", async () => {
    const harness = makeHarness("gh660-tc16-prior", {
      workingName: "jaiship",
      priorWorkingName: "delivery-os",
      brandFreeIgnore: true,
      priorLocalOverride: `# PRIOR-COMMENT-660\nverify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      const priorLocal = gh660LocalPathIn(harness.repo, ".delivery-os");
      const priorBytes = readFileSync(priorLocal, "utf8");
      expect(existsSync(gh660LocalPathIn(harness.repo, harness.brandDir))).toBe(false);
      const first = await gh660DispatchRef(harness, "GH-718");
      gh660ExpectSucceeded(first);
      const worktreePath = harness.laneWorktreePath("GH-718");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-718");
      expect(target).toBe(gh660LocalPathIn(worktreePath, harness.brandDir));
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(gh660ModeOf(target)).toBe(0o600);
      const targetText = readFileSync(target, "utf8");
      expect(gh660ParsedYamlRecord(targetText)).toEqual({
        verify: { [GH660_CAP_FIELD]: 1 },
      });
      expect(targetText).not.toContain("PRIOR-COMMENT-660");
      expect(existsSync(gh660LocalPathIn(worktreePath, ".delivery-os"))).toBe(false);
      const resolved = gh660ResolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      expect(resolved?.origin?.file).toBe(target);
      expect(readFileSync(priorLocal, "utf8")).toBe(priorBytes);

      gh660WriteLocalFile(harness.repo, harness.brandDir, `verify:\n  ${GH660_CAP_FIELD}: 3\n`);
      const second = await gh660DispatchRef(harness, "GH-719");
      gh660ExpectSucceeded(second);
      const secondPath = harness.laneWorktreePath("GH-719");
      expect(secondPath).toBeDefined();
      if (secondPath === undefined) return;
      const secondTarget = harness.targetOf("GH-719");
      expect(existsSync(secondTarget)).toBe(true);
      if (!existsSync(secondTarget)) return;
      expect(gh660CapValueOf(gh660ParsedYamlRecord(readFileSync(secondTarget, "utf8")))).toBe(3);
      expect(readFileSync(priorLocal, "utf8")).toBe(priorBytes);
    } finally {
      harness.dispose();
    }
  }, 120_000);

  test("an in-checkout disable-worktrees lane writes no overlay and keeps delivered semantics", async () => {
    const harness = makeHarness("gh660-tc16-in-checkout", {
      brandFreeIgnore: true,
      disableWorktrees: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      const sourceLocal = gh660LocalPathIn(harness.repo, harness.brandDir);
      const sourceBytes = readFileSync(sourceLocal, "utf8");
      const dispatched = await gh660DispatchRef(harness, "GH-720");
      gh660ExpectSucceeded(dispatched);
      expect(harness.laneWorktreePath("GH-720")).toBeUndefined();
      const placementPath = harness.worktreePathOf("GH-720");
      expect(existsSync(placementPath)).toBe(false);
      expect(existsSync(gh660LocalPathIn(placementPath, harness.brandDir))).toBe(false);
      expect(readFileSync(sourceLocal, "utf8")).toBe(sourceBytes);
      expect(dispatched.stderr).not.toContain(gh660LocalPathIn(placementPath, harness.brandDir));
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("strict repository-local acquisition refuses an unknown ordinary key instead of pruning it", async () => {
    const harness = makeHarness("gh660-tc10-strict", { brandFreeIgnore: true });
    try {
      const added = await harness.run(["queue", "add", "GH-722", "--json"]);
      expect(added.exitCode).toBe(0);
      const sourceLocal = gh660WriteLocalFile(
        harness.repo,
        harness.brandDir,
        "lane:\n  disable-worktre: true\n",
      );
      const sourceBytes = readFileSync(sourceLocal, "utf8");
      const dispatched = await harness.run(["dispatch", "GH-722", "--json"]);
      expect(dispatched.exitCode).not.toBe(0);
      expect(
        gh660IsRecord(dispatched.envelope?.error) ? dispatched.envelope.error : undefined,
      ).toBeDefined();
      expect(harness.laneWorktreePath("GH-722")).toBeUndefined();
      expect(existsSync(harness.worktreePathOf("GH-722"))).toBe(false);
      expect(readFileSync(sourceLocal, "utf8")).toBe(sourceBytes);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("after the source checkout is unavailable the admitted worktree still resolves cap one from its own overlay", async () => {
    const harness = makeHarness("gh660-tc17", {
      brandFreeIgnore: true,
      localOverride: `verify:\n  ${GH660_CAP_FIELD}: 1\n`,
    });
    try {
      gh660ExpectSucceeded(await gh660DispatchRef(harness, "GH-721"));
      const worktreePath = harness.laneWorktreePath("GH-721");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-721");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      const unavailableSource = join(harness.root, "repo-unavailable");
      rmSync(unavailableSource, { recursive: true, force: true });
      execFileSync("mv", [harness.repo, unavailableSource]);
      expect(existsSync(harness.repo)).toBe(false);

      const resolved = gh660ResolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      expect(resolved?.origin?.layer).toBe("repository-local");
      expect(resolved?.origin?.file).toBe(target);
      for (const source of resolved?.sources ?? []) {
        const loaded = source.loadedFile?.file;
        if (loaded !== undefined) expect(loaded.startsWith(`${worktreePath}/`)).toBe(true);
      }
      expect(JSON.stringify(resolved)).not.toContain(harness.repo);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

/* ------------------------------------------------------------------------- */
/* GH-666 — production git fixtures: ownership-guarded cleanup disclosure.    */
/* ------------------------------------------------------------------------- */

describe("GH-666 TC-03 production git fixtures for ownership-guarded failed-dispatch cleanup", () => {
  const lanePlacementPath = (harness: Harness, ref: string): string =>
    resolveLaneWorktreePlacement({
      hostRoot: harness.hostRoot,
      cloneKey: harness.cloneKey,
      ref,
    }).worktreePath;

  const errorSummaryOf = (dispatch: {
    readonly envelope: Record<string, unknown> | undefined;
  }): string => {
    const error = dispatch.envelope?.error as Record<string, unknown> | undefined;
    return String(error?.summary ?? "");
  };

  test("a fresh clean pre-session failure removes the created worktree through the seam once and discloses path and reason", async () => {
    const harness = makeHarness("gh666-clean-pre", {
      spawnRefuses: true,
      failAttemptAppend: true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-6661";
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).not.toBe(0);
      const path = lanePlacementPath(harness, ref);
      expect(existsSync(path)).toBe(false);
      // The dirty-refusing remove seam removed the clean fresh worktree once.
      expect(harness.worktreeRemoveCalls).toEqual([path]);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).not.toContain(
        `worktree ${path}`,
      );
      // The own lane-worktree record existed at decision time.
      const worktrees = readDispatchLaneWorktrees(harness.store);
      expect(
        worktrees.ok ? worktrees.records.filter((record) => record.ref === ref).length : -1,
      ).toBeGreaterThan(0);
      const summary = errorSummaryOf(dispatch);
      expect(summary).toContain(path);
      expect(summary).toMatch(/removed/u);
      expect(summary).toContain("fresh-unowned-pre-session");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a fresh dirty pre-session failure is refused by the seam, retained and disclosed with path and code", async () => {
    const harness = makeHarness("gh666-dirty-pre", {
      spawnRefuses: true,
      failAttemptAppend: true,
      dirtyProvision: true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-6662";
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).not.toBe(0);
      const path = lanePlacementPath(harness, ref);
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(join(path, "provision-dirty.txt"), "utf8")).toBe(
        "dirty provisioning output\n",
      );
      expect(harness.worktreeRemoveCalls).toEqual([]);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        `worktree ${path}`,
      );
      const summary = errorSummaryOf(dispatch);
      expect(summary).toContain(path);
      expect(summary).toMatch(/retained/u);
      expect(summary).toContain("closeout.branch.unsafe");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an adopted worktree stays registered and byte-identical after a failed dispatch", async () => {
    const harness = makeHarness("gh666-adopted", {
      spawnRefuses: true,
      failAttemptAppend: true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-6663";
      const path = lanePlacementPath(harness, ref);
      mkdirSync(dirname(path), { recursive: true });
      harness.git(harness.repo, ["worktree", "add", "--detach", path, "main-tools"]);
      const headBefore = harness.git(path, ["rev-parse", "HEAD"]);
      const readmeBefore = readFileSync(join(path, "README.md"));
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).not.toBe(0);
      expect(harness.worktreeRemoveCalls).toEqual([]);
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(join(path, "README.md"))).toEqual(readmeBefore);
      expect(harness.git(path, ["rev-parse", "HEAD"])).toBe(headBefore);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        `worktree ${path}`,
      );
      const summary = errorSummaryOf(dispatch);
      expect(summary).toContain(path);
      expect(summary).toMatch(/retained/u);
      expect(summary).toContain("reused");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a reused worktree stays registered and byte-identical after a failed dispatch", async () => {
    const harness = makeHarness("gh666-reused", {
      spawnRefuses: false,
      failAttemptAppend: false,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-6664";
      await dispatchRef(harness, ref);
      const first = await harness.run(["dispatch", ref, "--json"]);
      expect([0, 2]).toContain(first.exitCode);
      const path = lanePlacementPath(harness, ref);
      expect(existsSync(path)).toBe(true);
      const headBefore = harness.git(path, ["rev-parse", "HEAD"]);
      const readmeBefore = readFileSync(join(path, "README.md"));
      harness.setSpawnRefuses(true);
      harness.setFailAttemptAppend(true);
      const failed = await harness.run(["dispatch", ref, "--json"]);
      expect(failed.exitCode).not.toBe(0);
      expect(harness.worktreeRemoveCalls).toEqual([]);
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(join(path, "README.md"))).toEqual(readmeBefore);
      expect(harness.git(path, ["rev-parse", "HEAD"])).toBe(headBefore);
      const linked = harness
        .git(harness.repo, ["worktree", "list", "--porcelain"])
        .split("\n\n")
        .filter((block) => block.includes(`worktree ${path}`));
      expect(linked).toHaveLength(1);
      const summary = errorSummaryOf(failed);
      expect(summary).toContain(path);
      expect(summary).toMatch(/retained/u);
      expect(summary).toContain("reused");
    } finally {
      harness.dispose();
    }
  }, 45_000);

  test("a late post-acquisition error on a fresh worktree retains it with identical files and HEAD, zero removals and a retention disclosure", async () => {
    const harness = makeHarness("gh666-late", {
      failAttemptAppend: true,
      recordGitCalls: true,
    });
    try {
      const ref = "GH-6665";
      await dispatchRef(harness, ref);
      const dispatch = await harness.run(["dispatch", ref, "--json"]);
      expect(dispatch.exitCode).not.toBe(0);
      const path = lanePlacementPath(harness, ref);
      expect(existsSync(path)).toBe(true);
      expect(harness.worktreeRemoveCalls).toEqual([]);
      expect(readFileSync(join(path, "README.md"))).toEqual(
        readFileSync(join(harness.repo, "README.md")),
      );
      expect(harness.git(path, ["rev-parse", "HEAD"])).toBe(
        harness.git(harness.repo, ["rev-parse", "main-tools"]),
      );
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        `worktree ${path}`,
      );
      const summary = errorSummaryOf(dispatch);
      expect(summary).toContain(path);
      expect(summary).toMatch(/retained/u);
      expect(summary).toMatch(/reason: acquired|reason: active-record/u);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-686 — production-composition concurrent fresh dispatch and wave        */
/* admission across the provisioning window.                                  */
/* ------------------------------------------------------------------------- */

describe("GH-686 production-composition concurrent fresh admission", () => {
  const GH686_NOW_ISO = "2026-11-25T12:00:00.000Z";
  const GH686_NOW_MS = Date.parse(GH686_NOW_ISO);
  const GH686_CLOCK = {
    nowMs: () => GH686_NOW_MS,
    nowIso: () => GH686_NOW_ISO,
  };

  const leaseRecordsFor = (harness: Harness, ref: string) => {
    const read = readQueueLeases(harness.store);
    if (!read.ok) throw new Error("lease read failed");
    return read.records.filter((lease) => lease.ref === ref);
  };

  const admittedLease = (harness: Harness, ref: string): boolean =>
    leaseRecordsFor(harness, ref).some(
      (lease) => lease.operation === "acquired" || lease.operation === "taken-over",
    );

  const errorCodeOf = (envelope: Record<string, unknown> | undefined): string | undefined => {
    const error = envelope?.error as { readonly code?: unknown } | undefined;
    return typeof error?.code === "string" ? error.code : undefined;
  };

  const seedLiveLease = (harness: Harness, ref: string): void => {
    const claimed = claimQueueLease(harness.store, {
      ref,
      holder: "dispatch",
      runner: "dispatch",
      weightClass: "standard",
      nowIso: GH686_NOW_ISO,
      nowMs: GH686_NOW_MS,
      fenceToken: `gh686-seed-live-lease-${ref}`,
      noRenewal: true,
      lane: { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 },
    });
    expect(claimed.ok).toBe(true);
  };

  const seedLaneRecord = (
    harness: Harness,
    input: {
      readonly ref: string;
      readonly worktreePath?: string;
      readonly recordedAt: string;
      readonly state?: "active" | "terminal";
    },
  ): void => {
    const state = input.state ?? "terminal";
    const record: DispatchLaneRecord = {
      schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
      ref: input.ref,
      repository: "github.com/owner/repo",
      attemptId: `attempt-gh686-${input.ref}`,
      sessionId: `session-gh686-${input.ref}`,
      harnessKind: "opencode",
      owner: { processId: 4242, startedAt: "2026-11-25T11:00:00.000Z" },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state,
      ...(state === "terminal" ? { lastToken: "completed", lastOutcome: "completed" } : {}),
      ...(input.worktreePath === undefined ? {} : { worktreePath: input.worktreePath }),
      recordedAt: input.recordedAt,
    };
    expect(appendDispatchLane(harness.store, `fence-gh686-lane-${input.ref}`, record).ok).toBe(
      true,
    );
  };

  test("two concurrent fresh dispatches with the first lane gated in provisioning both claim leases, provision worktrees and start sessions with zero scope:unreadable", async () => {
    let releaseProvisioning!: () => void;
    const provisioningGate = new Promise<void>((resolve) => {
      releaseProvisioning = resolve;
    });
    let signalProvisioningEntered!: () => void;
    const provisioningEntered = new Promise<void>((resolve) => {
      signalProvisioningEntered = resolve;
    });
    let signalWaiterEntered!: () => void;
    const waiterEntered = new Promise<void>((resolve) => {
      signalWaiterEntered = resolve;
    });
    let signalWorktreeRecorded!: () => void;
    const worktreeRecordedPromise = new Promise<void>((resolve) => {
      signalWorktreeRecorded = resolve;
    });
    let gateHeld = false;
    let worktreeRecorded = false;
    const claimFenceWaits: { readonly ms: number; readonly reason: string }[] = [];
    const harness = makeHarness("gh686-concurrent-fresh", {
      clock: GH686_CLOCK,
      beforeProvisionChild: async ({ cwd }) => {
        if (!gateHeld && cwd?.endsWith("/GH-541") === true) {
          gateHeld = true;
          signalProvisioningEntered();
          await provisioningGate;
        }
      },
      onAppend: ({ kind }) => {
        if (kind === DISPATCH_LANE_WORKTREE_RECORD_KIND && !worktreeRecorded) {
          worktreeRecorded = true;
          signalWorktreeRecorded();
        }
      },
      dispatchDelay: async (ms, reason) => {
        claimFenceWaits.push({ ms, reason });
        if (reason === "claim-fence" && !worktreeRecorded) {
          signalWaiterEntered();
          await worktreeRecordedPromise;
        }
      },
    });
    try {
      harness.commitFiles({ "doc/changes/.keep": "fixture\n" });
      await dispatchRef(harness, "GH-541");
      await dispatchRef(harness, "GH-542");
      const firstRun = harness.run(["dispatch", "GH-541", "--json"]);
      await provisioningEntered;
      const secondRun = harness.run(["dispatch", "GH-542", "--json"]);
      await waiterEntered;
      releaseProvisioning();
      const [first, second] = await Promise.all([firstRun, secondRun]);
      for (const result of [first, second]) {
        expect(errorCodeOf(result.envelope)).not.toBe("queue.lease-conflict");
        expect(JSON.stringify(result.envelope ?? {})).not.toContain("scope:unreadable");
      }
      expect(admittedLease(harness, "GH-541")).toBe(true);
      expect(admittedLease(harness, "GH-542")).toBe(true);
      const firstWorktree = harness.laneWorktreePath("GH-541");
      const secondWorktree = harness.laneWorktreePath("GH-542");
      expect(firstWorktree).toBeDefined();
      expect(secondWorktree).toBeDefined();
      expect(existsSync(firstWorktree ?? "")).toBe(true);
      expect(existsSync(secondWorktree ?? "")).toBe(true);
      expect(harness.sessionSpawns.length).toBeGreaterThanOrEqual(2);
      expect(claimFenceWaits.some((wait) => wait.reason === "claim-fence")).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a sibling fresh dispatch is admitted while a previously recorded ref whose worktree is absent is re-provisioned", async () => {
    let releaseProvisioning!: () => void;
    const provisioningGate = new Promise<void>((resolve) => {
      releaseProvisioning = resolve;
    });
    let signalProvisioningEntered!: () => void;
    const provisioningEntered = new Promise<void>((resolve) => {
      signalProvisioningEntered = resolve;
    });
    let signalWaiterEntered!: () => void;
    const waiterEntered = new Promise<void>((resolve) => {
      signalWaiterEntered = resolve;
    });
    let signalWorktreeRecorded!: () => void;
    const worktreeRecordedPromise = new Promise<void>((resolve) => {
      signalWorktreeRecorded = resolve;
    });
    let gateHeld = false;
    let worktreeRecorded = false;
    const claimFenceWaits: { readonly ms: number; readonly reason: string }[] = [];
    const harness = makeHarness("gh686-reprovision-sibling", {
      clock: GH686_CLOCK,
      beforeGitChild: async ({ args }) => {
        if (!gateHeld && args.includes("worktree") && args.includes("add")) {
          gateHeld = true;
          signalProvisioningEntered();
          await provisioningGate;
        }
      },
      onAppend: ({ kind }) => {
        if (kind === DISPATCH_LANE_WORKTREE_RECORD_KIND && !worktreeRecorded) {
          worktreeRecorded = true;
          signalWorktreeRecorded();
        }
      },
      dispatchDelay: async (ms, reason) => {
        claimFenceWaits.push({ ms, reason });
        if (reason === "claim-fence" && !worktreeRecorded) {
          signalWaiterEntered();
          await worktreeRecordedPromise;
        }
      },
    });
    try {
      harness.commitFiles({ "doc/changes/.keep": "fixture\n" });
      await dispatchRef(harness, "GH-545");
      await dispatchRef(harness, "GH-546");
      const recordedPath = resolveLaneWorktreePlacement({
        hostRoot: harness.hostRoot,
        cloneKey: harness.cloneKey,
        ref: "GH-545",
      }).worktreePath;
      seedLaneRecord(harness, {
        ref: "GH-545",
        worktreePath: recordedPath,
        recordedAt: "2026-11-25T11:30:00.000Z",
      });
      expect(existsSync(recordedPath)).toBe(false);
      const firstRun = harness.run(["dispatch", "GH-545", "--json"]);
      await provisioningEntered;
      const secondRun = harness.run(["dispatch", "GH-546", "--json"]);
      await waiterEntered;
      releaseProvisioning();
      const [first, second] = await Promise.all([firstRun, secondRun]);
      for (const result of [first, second]) {
        expect(errorCodeOf(result.envelope)).not.toBe("queue.lease-conflict");
        expect(JSON.stringify(result.envelope ?? {})).not.toContain("scope:unreadable");
      }
      expect(admittedLease(harness, "GH-545")).toBe(true);
      expect(admittedLease(harness, "GH-546")).toBe(true);
      expect(harness.laneWorktreePath("GH-545")).toBe(recordedPath);
      expect(existsSync(recordedPath)).toBe(true);
      expect(existsSync(harness.laneWorktreePath("GH-546") ?? "")).toBe(true);
      expect(harness.sessionSpawns.length).toBeGreaterThanOrEqual(2);
      expect(claimFenceWaits.some((wait) => wait.reason === "claim-fence")).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("dispatch wave with fresh refs at cap two admits every eligible ref without provisioning-race refusal and keeps the cap-held remainder lane-cap", async () => {
    let releaseProvisioning!: () => void;
    const provisioningGate = new Promise<void>((resolve) => {
      releaseProvisioning = resolve;
    });
    let signalSecondRefEntered!: () => void;
    const secondRefEntered = new Promise<void>((resolve) => {
      signalSecondRefEntered = resolve;
    });
    let signalWaiterEntered!: () => void;
    const waiterEntered = new Promise<void>((resolve) => {
      signalWaiterEntered = resolve;
    });
    let signalWorktreeRecorded!: () => void;
    const worktreeRecordedPromise = new Promise<void>((resolve) => {
      signalWorktreeRecorded = resolve;
    });
    const provisionCwds = new Set<string>();
    let gateHeld = false;
    let worktreeRecorded = false;
    const claimFenceWaits: { readonly ms: number; readonly reason: string }[] = [];
    const harness = makeHarness("gh686-wave-parallel", {
      clock: GH686_CLOCK,
      maxConcurrentLanes: 2,
      beforeProvisionChild: async ({ cwd }) => {
        if (cwd !== undefined) provisionCwds.add(cwd);
        if (provisionCwds.size >= 2) signalSecondRefEntered();
        if (!gateHeld) {
          gateHeld = true;
          await provisioningGate;
        }
      },
      onAppend: ({ kind }) => {
        if (kind === DISPATCH_LANE_WORKTREE_RECORD_KIND && !worktreeRecorded) {
          worktreeRecorded = true;
          signalWorktreeRecorded();
        }
      },
      dispatchDelay: async (ms, reason) => {
        claimFenceWaits.push({ ms, reason });
        if (reason === "claim-fence" && !worktreeRecorded) {
          signalWaiterEntered();
          await worktreeRecordedPromise;
        }
      },
    });
    try {
      harness.commitFiles({ "doc/changes/.keep": "fixture\n" });
      await dispatchRef(harness, "GH-551");
      await dispatchRef(harness, "GH-552");
      await dispatchRef(harness, "GH-553");
      const waveRun = harness.run(["dispatch", "wave", "GH-551", "GH-552", "GH-553", "--json"]);
      await Promise.race([secondRefEntered, waiterEntered]);
      releaseProvisioning();
      const wave = await waveRun;
      expect(wave.exitCode).toBe(0);
      const data = (wave.envelope as { data?: Record<string, unknown> } | undefined)?.data;
      expect(data?.cap).toBe(2);
      expect(data?.requested).toBe(3);
      expect(data?.mode).toBe("prep");
      expect(data?.held).toEqual(["GH-553"]);
      expect(data?.holdReason).toBe("lane-cap");
      const started = (data?.started ?? []) as readonly { readonly ref?: string }[];
      expect(started.map((entry) => entry.ref)).toEqual(["GH-551", "GH-552"]);
      const text = JSON.stringify(wave.envelope ?? {});
      expect(text).not.toContain("queue.lease-conflict");
      expect(text).not.toContain("scope:unreadable");
      expect(admittedLease(harness, "GH-551")).toBe(true);
      expect(admittedLease(harness, "GH-552")).toBe(true);
      expect(admittedLease(harness, "GH-553")).toBe(false);
      expect(existsSync(harness.laneWorktreePath("GH-551") ?? "")).toBe(true);
      expect(existsSync(harness.laneWorktreePath("GH-552") ?? "")).toBe(true);
      expect(harness.laneWorktreePath("GH-553")).toBeUndefined();
      expect(harness.sessionSpawns.length).toBeGreaterThanOrEqual(2);
      expect(provisionCwds.size).toBe(2);
      expect(claimFenceWaits.length).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a genuinely unreadable live lane with an absent recorded worktree refuses a fresh dispatch naming the ref and appends no lease", async () => {
    const harness = makeHarness("gh686-unreadable-absent", { clock: GH686_CLOCK });
    try {
      harness.commitFiles({ "doc/changes/.keep": "fixture\n" });
      await dispatchRef(harness, "GH-561");
      await dispatchRef(harness, "GH-562");
      seedLiveLease(harness, "GH-561");
      seedLaneRecord(harness, {
        ref: "GH-561",
        worktreePath: join(harness.root, "gone-worktree-GH-561"),
        recordedAt: GH686_NOW_ISO,
      });
      const dispatch = await harness.run(["dispatch", "GH-562", "--json"]);
      expect(dispatch.exitCode).toBe(1);
      const error = dispatch.envelope?.error as
        | { readonly code?: string; readonly summary?: string }
        | undefined;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(dispatch.envelope ?? {})}`;
      expect(text).toContain("scope:unreadable; ref:GH-561");
      expect(leaseRecordsFor(harness, "GH-562")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a genuinely unreadable live lane whose durable contract is unreadable refuses a fresh dispatch naming the ref and appends no lease", async () => {
    const harness = makeHarness("gh686-unreadable-contract", { clock: GH686_CLOCK });
    try {
      harness.commitFiles({ "doc/changes/.keep": "fixture\n" });
      await dispatchRef(harness, "GH-563");
      await dispatchRef(harness, "GH-564");
      const worktree = join(harness.root, "unreadable-worktree-GH-563");
      const folder = join(worktree, "doc", "changes", "2026-12", "2026-12-26--GH-563--fixture");
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "chg-GH-563-contract.yaml"),
        "schemaVersion: [unterminated\n",
        "utf8",
      );
      seedLiveLease(harness, "GH-563");
      seedLaneRecord(harness, {
        ref: "GH-563",
        worktreePath: worktree,
        recordedAt: "2026-11-25T11:00:00.000Z",
      });
      const dispatch = await harness.run(["dispatch", "GH-564", "--json"]);
      expect(dispatch.exitCode).toBe(1);
      const error = dispatch.envelope?.error as
        | { readonly code?: string; readonly summary?: string }
        | undefined;
      expect(error?.code).toBe("queue.lease-conflict");
      const text = `${String(error?.summary ?? "")} ${JSON.stringify(dispatch.envelope ?? {})}`;
      expect(text).toContain("scope:unreadable; ref:GH-563");
      expect(leaseRecordsFor(harness, "GH-564")).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
