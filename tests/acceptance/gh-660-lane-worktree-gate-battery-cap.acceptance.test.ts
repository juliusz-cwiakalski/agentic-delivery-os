/**
 * GH-660 acceptance carrier — AC-01..AC-07 (PROOF-17, TC-01).
 *
 * Authored first by the acceptance author in PH-01 before any coder phase and
 * kept read-only in every later phase. The carrier drives the real production
 * lane admission composition over temporary git repositories with the real
 * git binary, the real filesystem and the shared config resolver, with only
 * the harness session, version probe, credentials and provider transport
 * stubbed:
 * - AC-01: only the validated integer verify.max-concurrent-gate-batteries is
 *   projected from a current or prior repository-local override into the
 *   admitted worktree's own ignored config.local.yaml with mode 0600, and the
 *   worktree resolver and config CLI resolve it from that worktree only.
 * - AC-02: two fresh admitted worktrees each resolve cap one from their own
 *   overlay, compose the same host slot root, and two real processes contend
 *   at cap one without exceeding one active holder.
 * - AC-03: source canary keys, credential-looking keys, env-like values and
 *   comments are never copied, unrelated lane-local values survive, and an
 *   identical existing cap leaves the file byte-unchanged.
 * - AC-04: conflicting, malformed, symlink, tracked and unowned targets
 *   refuse with a typed reason, no overwrite and no temporary sibling; the
 *   refusal maps to dispatch.session.spawn-failed with worktree-provision-
 *   refused; created worktrees roll back while reused ones remain registered.
 * - AC-05: the overlay write uses a same-directory 0600 temporary file and
 *   atomic rename, a write failure refuses admission with write-failed and
 *   no partial overlay, the DispatchWorktreeProvisioning overlay admission
 *   fact and the dispatch warning carry state and path only.
 * - AC-06: a missing override writes no overlay and keeps the shipped default
 *   2; production CI=true still reads an eligible override; disable-worktrees
 *   in-checkout writes none; after the source checkout is unavailable the
 *   worktree still resolves its own overlay with no source policy read.
 * - AC-07: the carrier is PH-01's declared edit-add path, the live secret-read
 *   boundary is clean, and the brand-free ignore glob stays load-bearing.
 *
 * Expected red on the base tree before delivery: base admission projects no
 * overlay, has no overlay admission fact or warning, and refuses nothing.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  chownSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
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
import { createConfigProgram } from "../../packages/cli/src/edge";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import {
  type DispatchWorktreeProvisioning,
  runDispatch,
} from "../../packages/core/src/app/dispatch";
import {
  latestDispatchLaneFor,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import { resolveLaneWorktreePlacement } from "../../packages/core/src/app/state-scope";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { resolveConfig } from "../../packages/core/src/config/index";
import type {
  BrandIdentity,
  CredentialPort,
  HarnessSpawnRunner,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import {
  SECRET_READ_ALLOWLIST,
  scan as scanSecretReads,
  validate as validateSecretReads,
} from "../../scripts/checks/secret-read-boundary";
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

const ROOT = process.cwd();
const CAP_KEY = "verify.max-concurrent-gate-batteries";
const CAP_FIELD = "max-concurrent-gate-batteries";
const LOCAL_FILE = "config.local.yaml";
const ACCEPTANCE_PATH = "tests/acceptance/gh-660-lane-worktree-gate-battery-cap.acceptance.test.ts";
const CONTRACT_PATH =
  "doc/changes/2026-12/2026-12-26--GH-660--provision-gate-battery-cap-into-lane-worktrees/chg-GH-660-contract.yaml";
const CONFIG_SOURCE_PATH = join(ROOT, "packages/adapters/src/file/config-source.ts");
const CONFIG_INDEX_PATH = join(ROOT, "packages/core/src/config/index.ts");
const SLOT_STORE_PATH = join(ROOT, "packages/adapters/src/file/gate-battery-slots.ts");
const ROOT_IS_PRIVILEGED = typeof process.getuid === "function" && process.getuid() === 0;

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parsedYamlRecord = (text: string): JsonRecord => {
  const parsed: unknown = parse(text);
  return isRecord(parsed) ? parsed : {};
};

const capValueOf = (document: JsonRecord): unknown => {
  const verify = document.verify;
  return isRecord(verify) ? verify[CAP_FIELD] : undefined;
};

const localPathIn = (root: string, configurationDirectoryName: string): string =>
  join(root, configurationDirectoryName, LOCAL_FILE);

const writeLocalFile = (root: string, configurationDirectoryName: string, body: string): string => {
  const path = localPathIn(root, configurationDirectoryName);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
  return path;
};

const modeOf = (path: string): number => statSync(path).mode & 0o777;

type ProductionHarness = {
  readonly root: string;
  readonly repo: string;
  readonly home: string;
  readonly hostRoot: string;
  readonly cloneKey: string;
  readonly stateDirectory: string;
  readonly brandDir: string;
  readonly workingName: string;
  readonly brand: BrandIdentity;
  readonly store: StateStorePort;
  readonly run: (
    argv: readonly string[],
    cwd?: string,
  ) => Promise<{
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope: JsonRecord | undefined;
  }>;
  readonly laneWorktreePath: (ref: string) => string | undefined;
  readonly worktreePathOf: (ref: string) => string;
  readonly targetOf: (ref: string) => string;
  readonly setOnProvisioningChild: (
    hook: ((input: { readonly args: readonly string[]; readonly cwd: string }) => void) | undefined,
  ) => void;
  readonly git: (cwd: string, args: readonly string[]) => string;
  readonly dispose: () => void;
};

type HarnessOptions = {
  readonly label: string;
  readonly workingName?: string;
  readonly priorWorkingName?: string;
  readonly disableWorktrees?: boolean;
  readonly environmentExtra?: Readonly<Record<string, string | undefined>>;
  readonly trackedLocalOverride?: string;
  readonly localOverride?: string;
  readonly priorLocalOverride?: string;
  readonly indexVersion?: 2 | 3 | 4;
  readonly objectFormat?: "sha1" | "sha256";
};

const makeHarness = async (options: HarnessOptions): Promise<ProductionHarness> => {
  const workingName = options.workingName ?? "delivery-os";
  const brandResult = resolveBrandIdentity({ workingName });
  if (!brandResult.ok) throw new Error("GH-660 fixture brand resolution failed");
  const brand = brandResult.value;
  const brandDir = brand.configDirectoryName;
  const priorDir =
    options.priorWorkingName === undefined
      ? undefined
      : resolveBrandIdentity({ workingName: options.priorWorkingName }).ok
        ? resolveBrandIdentity({ workingName: options.priorWorkingName }).value.configDirectoryName
        : undefined;

  const root = mkdtempSync(join(tmpdir(), `gh660-accept-${options.label}-`));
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
  git(repo, ["config", "user.email", "gh660@example.invalid"]);
  git(repo, ["config", "user.name", "GH-660 Acceptance Fixture"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  if (options.indexVersion !== undefined) {
    git(repo, ["config", "index.version", String(options.indexVersion)]);
  }
  writeFileSync(join(repo, "README.md"), "fixture\n");
  writeFileSync(join(repo, ".gitignore"), ".*/config.local.yaml\n");
  mkdirSync(join(repo, brandDir), { recursive: true });
  const providerConfig =
    options.disableWorktrees === true
      ? `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}lane:\n  disable-worktrees: true\n`
      : DEFAULT_MODE_PROVIDER_PROFILES_CONFIG;
  writeFileSync(join(repo, brandDir, PROVIDER_PROFILES_CONFIG_FILE), providerConfig);
  if (options.localOverride !== undefined) {
    writeLocalFile(repo, brandDir, options.localOverride);
  }
  if (options.priorLocalOverride !== undefined && priorDir !== undefined) {
    writeLocalFile(repo, priorDir, options.priorLocalOverride);
  }
  if (options.trackedLocalOverride !== undefined) {
    writeLocalFile(repo, brandDir, options.trackedLocalOverride);
  }
  git(repo, ["add", "README.md", ".gitignore", `${brandDir}/${PROVIDER_PROFILES_CONFIG_FILE}`]);
  if (options.trackedLocalOverride !== undefined) {
    git(repo, ["add", "-f", `${brandDir}/${LOCAL_FILE}`]);
  }
  git(repo, ["commit", "-q", "-m", "base"]);
  git(repo, ["remote", "add", "origin", "https://github.com/owner/repo.git"]);

  const home = mkdtempSync(join(tmpdir(), `gh660-accept-home-${options.label}-`));
  const hostRoot = join(home, brand.stateDirectoryName);
  const scopeOutcome = cloneScopeFor({
    cwd: repo,
    hostRoot,
    home,
    brand,
  });
  const stateDirectory = scopeOutcome.scope.stateLocation;
  const cloneKey = scopeOutcome.scope.kind === "project" ? scopeOutcome.scope.cloneKey : "unbound";

  let onProvisioningChild:
    | ((input: { readonly args: readonly string[]; readonly cwd: string }) => void)
    | undefined;
  const spawnRunner: HarnessSpawnRunner = async (file, args, spawnOptions) => {
    if (file === "pnpm") {
      const cwd = spawnOptions.cwd ?? "";
      onProvisioningChild?.({ args, cwd });
      return {
        stdout: "",
        stderr: "synthetic install/build child failure\n",
        status: 0,
        timedOut: false,
      };
    }
    if (args.includes("--version")) {
      return { stdout: "opencode v2.3.2", stderr: "", status: 0, timedOut: false };
    }
    return {
      stdout: JSON.stringify({
        session: { id: "session-660" },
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
  const environment = {
    HOME: home,
    PATH: process.env.PATH ?? "",
    HARNESS_MODEL: "synthetic/model-large",
    HARNESS_SMALL_MODEL: "synthetic/model-small",
    ...(options.environmentExtra ?? {}),
  };
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({
      status: "answered" as const,
      stdout: "opencode v2.3.2",
    }),
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName,
    processId: process.pid,
    repositoryFacts: { originUrl: "https://github.com/owner/repo.git" },
    dispatchDelay: async () => {},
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
  });
  const invocation = {
    command: "dispatch",
    groupScoped: false,
    ...(options.priorWorkingName === undefined
      ? {}
      : { priorWorkingName: options.priorWorkingName }),
  };
  const program = await Promise.resolve(composer(brand, invocation));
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
    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    const streams: CliStreams = {
      stdout: {
        write: (chunk: string) => {
          stdoutChunks.push(chunk);
        },
      },
      stderr: {
        write: (chunk: string) => {
          stderrChunks.push(chunk);
        },
      },
    };
    ordinal += 1;
    const previous = process.cwd();
    if (cwd !== undefined) process.chdir(cwd);
    try {
      const exitCode = await runCli(argv, streams, {
        brand,
        clock: { now: () => Date.parse("2026-12-26T12:00:00.000Z") },
        newRunId: () => `run-gh660-${String(ordinal)}`,
        secrets: [],
        program,
      });
      const stdout = stdoutChunks.join("").trim();
      const stderr = stderrChunks.join("");
      let envelope: JsonRecord | undefined;
      if (stdout.startsWith("{") && stdout.endsWith("}")) {
        try {
          const parsed: unknown = JSON.parse(stdout);
          envelope = isRecord(parsed) ? parsed : undefined;
        } catch {
          envelope = undefined;
        }
      }
      return { exitCode, stdout, stderr, envelope };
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
    hostRoot,
    cloneKey,
    stateDirectory,
    brandDir,
    workingName,
    brand,
    store,
    run,
    laneWorktreePath: (ref) => {
      const lanes = readDispatchLanes(store);
      return lanes.ok ? latestDispatchLaneFor(lanes.records, ref)?.worktreePath : undefined;
    },
    worktreePathOf,
    targetOf: (ref) => localPathIn(worktreePathOf(ref), brandDir),
    setOnProvisioningChild: (hook) => {
      onProvisioningChild = hook;
    },
    git,
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      rmSync(home, { recursive: true, force: true });
    },
  };
};

const dispatchRef = async (harness: ProductionHarness, ref: string) => {
  const added = await harness.run(["queue", "add", ref, "--json"]);
  expect(added.exitCode, `queue add ${ref}`).toBe(0);
  return harness.run(["dispatch", ref, "--json"]);
};

const expectDispatchSucceeded = (result: {
  readonly exitCode: number;
  readonly envelope: JsonRecord | undefined;
}): void => {
  expect([0, 2]).toContain(result.exitCode);
  const error =
    isRecord(result.envelope) && isRecord(result.envelope.error)
      ? result.envelope.error
      : undefined;
  expect(error?.code).not.toBe("dispatch.session.spawn-failed");
};

const errorSummaryOf = (result: {
  readonly exitCode: number;
  readonly envelope: JsonRecord | undefined;
}): string => {
  const error =
    isRecord(result.envelope) && isRecord(result.envelope.error)
      ? result.envelope.error
      : undefined;
  return typeof error?.summary === "string" ? error.summary : "";
};

const errorCodeOf = (result: {
  readonly exitCode: number;
  readonly envelope: JsonRecord | undefined;
}): unknown => {
  const error =
    isRecord(result.envelope) && isRecord(result.envelope.error)
      ? result.envelope.error
      : undefined;
  return error?.code;
};

const expectProvisionRefusal = (
  result: { readonly exitCode: number; readonly envelope: JsonRecord | undefined },
  reason: string,
  targetPath: string,
): string => {
  expect(result.exitCode).toBe(1);
  expect(errorCodeOf(result)).toBe("dispatch.session.spawn-failed");
  const summary = errorSummaryOf(result);
  expect(summary).toContain("worktree-provision-refused");
  expect(summary).toContain(reason);
  expect(summary).toContain(targetPath);
  return summary;
};

const warningLineFor = (stderr: string, targetPath: string): string | undefined =>
  stderr
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.includes(targetPath));

const expectDirectoryEntries = (directory: string, expected: readonly string[]): void => {
  expect(existsSync(directory)).toBe(true);
  if (!existsSync(directory)) return;
  expect(readdirSync(directory).sort()).toEqual([...expected].sort());
};

const resolveCapInDirectory = (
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
    ["enableProjectLocalConfig"]: true,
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
  const value = isRecord(verify) ? verify[CAP_FIELD] : undefined;
  const origin = resolved.value.origins[CAP_KEY];
  return { value, origin, sources: acquired.sources };
};

const configGetInDirectory = async (
  directory: string,
  workingName: string,
): Promise<
  | {
      readonly exitCode: number;
      readonly value: unknown;
      readonly origin: unknown;
      readonly stdout: string;
      readonly stderr: string;
    }
  | undefined
> => {
  const built = createConfigProgram({
    workingName,
    environment: {},
    cwd: directory,
    homeDirectory: "/nonexistent-gh660-home",
    platform: runtimePlatform(),
    fs: nodeFileSystemFacts(),
  });
  expect(built.ok).toBe(true);
  if (!built.ok) return undefined;
  let stdout = "";
  let stderr = "";
  const exitCode = await runCli(
    ["config", "get", CAP_KEY, "--show-origin", "--json", "--enable-project-local-config"],
    {
      stdout: {
        write: (chunk: string) => {
          stdout += chunk;
        },
      },
      stderr: {
        write: (chunk: string) => {
          stderr += chunk;
        },
      },
    },
    {
      brand: built.brand,
      clock: { now: () => 0 },
      newRunId: () => "run-gh660-config",
      secrets: built.secrets,
      program: built.program,
    },
  );
  expect(exitCode, `config get stderr: ${stderr}`).toBe(0);
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  const data = isRecord(parsed) && isRecord(parsed.data) ? parsed.data : undefined;
  return { exitCode, value: data?.value, origin: data?.origin, stdout, stderr };
};

const lastJsonLine = (stdout: string, stderr: string): JsonRecord => {
  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const last = lines[lines.length - 1];
  if (last === undefined) throw new Error(`worker printed no outcome: ${stderr}`);
  const parsed: unknown = JSON.parse(last);
  if (!isRecord(parsed)) throw new Error(`worker outcome is not an object: ${last}`);
  return parsed;
};

const contentionWorkerSource = (): string =>
  [
    `import { acquireFileConfig, nodeFileSystemFacts, runtimePlatform } from ${JSON.stringify(CONFIG_SOURCE_PATH)};`,
    `import { resolveConfig } from ${JSON.stringify(CONFIG_INDEX_PATH)};`,
    `import { createGateBatterySlotStore } from ${JSON.stringify(SLOT_STORE_PATH)};`,
    'import { closeSync, openSync, readFileSync, readdirSync, rmSync } from "node:fs";',
    'import { join } from "node:path";',
    "const [worktreePath, configurationDirectoryName, hostRoot, ref, activeDir, startAtText, holdMsText] =",
    "  process.argv.slice(2);",
    "const startAt = Number(startAtText);",
    "const holdMs = Number(holdMsText);",
    "const acquired = acquireFileConfig({",
    "  platform: runtimePlatform(),",
    '  homeDirectory: "/nonexistent-gh660-home",',
    "  environment: {},",
    "  gitRoot: worktreePath,",
    "  enableSystemConfig: false,",
    "  enableUserConfig: false,",
    "  enableProjectLocalConfig: true,",
    "  configurationDirectoryName,",
    "  fs: nodeFileSystemFacts(),",
    "});",
    'if (!acquired.ok) throw new Error("config acquisition failed");',
    "const resolved = resolveConfig({ sources: acquired.sources });",
    'if (!resolved.ok) throw new Error("config resolution failed");',
    "const verify = resolved.value.values.verify;",
    "const resolvedCap = verify && typeof verify === 'object' && !Array.isArray(verify)",
    '  ? verify["max-concurrent-gate-batteries"]',
    "  : undefined;",
    "const limit = typeof resolvedCap === 'number' ? resolvedCap : -1;",
    "const isAlive = (pid) => {",
    "  if (pid === process.pid) return true;",
    "  try {",
    "    process.kill(pid, 0);",
    "    return true;",
    "  } catch (error) {",
    '    return Boolean(error && typeof error === "object" && error.code === "EPERM");',
    "  }",
    "};",
    "const store = createGateBatterySlotStore({ hostRoot, pid: process.pid, isAlive });",
    "const delay = startAt - Date.now();",
    "if (delay > 0) Bun.sleepSync(delay);",
    "let lease;",
    "for (let attempt = 0; attempt < 15000 && lease === undefined; attempt += 1) {",
    "  const result = store.acquire({ changeRef: ref, limit });",
    "  if (result.ok) lease = result;",
    '  else if (result.reason === "full") Bun.sleepSync(2);',
    "  else throw new Error(result.detail);",
    "}",
    'if (lease === undefined) throw new Error("timed out acquiring a slot");',
    "const acquiredAt = Date.now();",
    "const marker = join(activeDir, lease.slot);",
    "let markerFd;",
    "const conflicts = [];",
    "try {",
    "  markerFd = openSync(marker, 'wx', 0o600);",
    "} catch (error) {",
    "  if (error && typeof error === 'object' && error.code === 'EEXIST') {",
    '    conflicts.push("duplicate:" + lease.slot);',
    "  } else {",
    "    throw error;",
    "  }",
    "}",
    "try {",
    "  const holder = JSON.parse(readFileSync(lease.path, 'utf8'));",
    "  if (holder.changeRef !== ref || holder.pid !== process.pid) {",
    '    conflicts.push("holder:" + lease.slot);',
    "  }",
    "  const visible = readdirSync(join(hostRoot, 'gate-battery-slots')).filter((name) =>",
    "    /^slot-\\\\d+$/.test(name),",
    "  );",
    '  if (visible.length > limit) conflicts.push("limit:" + String(visible.length));',
    "  Bun.sleepSync(holdMs);",
    "} finally {",
    "  if (markerFd !== undefined) {",
    "    closeSync(markerFd);",
    "    rmSync(marker, { force: true });",
    "  }",
    "}",
    "const releasedAt = Date.now();",
    "store.release(lease);",
    "console.log(",
    "  JSON.stringify({",
    "    pid: process.pid,",
    "    resolvedCap,",
    "    slots: [lease.slot],",
    "    conflicts,",
    "    intervals: [{ acquiredAt, releasedAt, path: lease.path }],",
    "    slotDirectory: join(hostRoot, 'gate-battery-slots'),",
    "  }),",
    ");",
  ].join("\n");

const canCreateForeignOwnedFile = (): boolean => {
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

describe("GH-660 AC-01 projection and worktree-local resolution", () => {
  test("a current repository-local override projects only the validated cap with mode 0600 into a fresh worktree and both resolvers see it", async () => {
    const harness = await makeHarness({ label: "ac1-current" });
    try {
      const sourceLocal = writeLocalFile(
        harness.repo,
        harness.brandDir,
        `verify:\n  ${CAP_FIELD}: 1\n`,
      );
      const sourceBytes = readFileSync(sourceLocal, "utf8");
      const dispatched = await dispatchRef(harness, "GH-660");
      expectDispatchSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-660");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-660");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(target.startsWith(`${worktreePath}/`)).toBe(true);
      expect(modeOf(target)).toBe(0o600);
      expect(parsedYamlRecord(readFileSync(target, "utf8"))).toEqual({
        verify: { [CAP_FIELD]: 1 },
      });
      const resolved = resolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      expect(resolved?.origin?.layer).toBe("repository-local");
      expect(resolved?.origin?.file).toBe(target);
      const configCli = await configGetInDirectory(worktreePath, harness.workingName);
      expect(configCli?.value).toBe(1);
      expect(String(configCli?.origin)).toContain("layer=repository-local");
      expect(String(configCli?.origin)).toContain(target);
      const invoking = resolveCapInDirectory(harness.repo, harness.brandDir);
      expect(invoking?.value).toBe(1);
      expect(invoking?.origin?.file).toBe(sourceLocal);
      expect(readFileSync(sourceLocal, "utf8")).toBe(sourceBytes);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a prior repository-local override projects only the validated scalar into the current worktree config directory without copying prior content", async () => {
    const harness = await makeHarness({
      label: "ac1-prior",
      workingName: "jaiship",
      priorWorkingName: "delivery-os",
    });
    try {
      const priorLocal = writeLocalFile(
        harness.repo,
        ".delivery-os",
        `# PRIOR-COMMENT-660\nverify:\n  ${CAP_FIELD}: 1\n`,
      );
      const priorBytes = readFileSync(priorLocal, "utf8");
      expect(existsSync(localPathIn(harness.repo, harness.brandDir))).toBe(false);
      const dispatched = await dispatchRef(harness, "GH-661");
      expectDispatchSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-661");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-661");
      expect(target).toBe(localPathIn(worktreePath, harness.brandDir));
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(modeOf(target)).toBe(0o600);
      const targetText = readFileSync(target, "utf8");
      expect(parsedYamlRecord(targetText)).toEqual({
        verify: { [CAP_FIELD]: 1 },
      });
      expect(targetText).not.toContain("PRIOR-COMMENT-660");
      expect(existsSync(localPathIn(worktreePath, ".delivery-os"))).toBe(false);
      const resolved = resolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      expect(resolved?.origin?.file).toBe(target);
      expect(readFileSync(priorLocal, "utf8")).toBe(priorBytes);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 AC-02 two fresh worktrees resolve cap one and contended across processes", () => {
  test("two fresh admitted worktrees resolve cap one from their own overlays and two processes share the host slot root without overlapping holders", async () => {
    const harness = await makeHarness({ label: "ac2" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const first = await dispatchRef(harness, "GH-662");
      expectDispatchSucceeded(first);
      const second = await dispatchRef(harness, "GH-663");
      expectDispatchSucceeded(second);
      const worktreeA = harness.laneWorktreePath("GH-662");
      const worktreeB = harness.laneWorktreePath("GH-663");
      expect(worktreeA).toBeDefined();
      expect(worktreeB).toBeDefined();
      if (worktreeA === undefined || worktreeB === undefined) return;
      expect(worktreeA).not.toBe(worktreeB);
      const targetA = localPathIn(worktreeA, harness.brandDir);
      const targetB = localPathIn(worktreeB, harness.brandDir);
      for (const target of [targetA, targetB]) {
        expect(existsSync(target)).toBe(true);
        if (!existsSync(target)) continue;
        expect(modeOf(target)).toBe(0o600);
        expect(capValueOf(parsedYamlRecord(readFileSync(target, "utf8")))).toBe(1);
      }
      const capA = resolveCapInDirectory(worktreeA, harness.brandDir);
      const capB = resolveCapInDirectory(worktreeB, harness.brandDir);
      expect(capA?.value).toBe(1);
      expect(capB?.value).toBe(1);
      expect(capA?.origin?.file).toBe(targetA);
      expect(capB?.origin?.file).toBe(targetB);

      const workerPath = join(harness.root, "contention-worker.ts");
      const activeDir = join(harness.root, "active");
      mkdirSync(activeDir, { recursive: true });
      writeFileSync(workerPath, contentionWorkerSource(), "utf8");
      const startAt = Date.now() + 500;
      const spawnWorker = (ref: string, worktreePath: string) =>
        Bun.spawn(
          [
            process.execPath,
            workerPath,
            worktreePath,
            harness.brandDir,
            harness.hostRoot,
            ref,
            activeDir,
            String(startAt),
            "250",
          ],
          { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
        );
      const children = [spawnWorker("GH-662", worktreeA), spawnWorker("GH-663", worktreeB)];
      const outcomes = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
        })),
      );
      const reports: JsonRecord[] = [];
      for (const outcome of outcomes) {
        expect(outcome.exitCode, outcome.stderr).toBe(0);
        if (outcome.exitCode !== 0) return;
        reports.push(lastJsonLine(outcome.stdout, outcome.stderr));
      }
      for (const report of reports) {
        expect(report.resolvedCap).toBe(1);
        expect(report.conflicts).toEqual([]);
        expect(report.slotDirectory).toBe(join(harness.hostRoot, "gate-battery-slots"));
        const intervals = Array.isArray(report.intervals) ? report.intervals : [];
        expect(intervals).toHaveLength(1);
        for (const interval of intervals) {
          if (!isRecord(interval)) continue;
          expect(
            String(interval.path).startsWith(join(harness.hostRoot, "gate-battery-slots/")),
          ).toBe(true);
        }
      }
      const firstIntervals =
        isRecord(reports[0]) && Array.isArray(reports[0].intervals) ? reports[0].intervals : [];
      const secondIntervals =
        isRecord(reports[1]) && Array.isArray(reports[1].intervals) ? reports[1].intervals : [];
      const firstInterval = firstIntervals[0];
      const secondInterval = secondIntervals[0];
      expect(isRecord(firstInterval)).toBe(true);
      expect(isRecord(secondInterval)).toBe(true);
      if (!isRecord(firstInterval) || !isRecord(secondInterval)) return;
      const firstStart = Number(firstInterval.acquiredAt);
      const firstEnd = Number(firstInterval.releasedAt);
      const secondStart = Number(secondInterval.acquiredAt);
      const secondEnd = Number(secondInterval.releasedAt);
      expect(Number.isFinite(firstStart)).toBe(true);
      expect(Number.isFinite(secondStart)).toBe(true);
      expect(firstEnd <= secondStart || secondEnd <= firstStart).toBe(true);
      expect(readdirSync(activeDir)).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 AC-03 canary exclusion and unrelated lane-local preservation", () => {
  const canaryCredential = ["CANARY", "CREDENTIAL", "660"].join("_");
  const CANARY_SOURCE = `# CANARY-COMMENT-660\nverify:\n  ${CAP_FIELD}: 987654\n  preflight-max-concurrent-commands: 7\n  quality-gates-bound-ms: 660660\ngithub:\n  credential:\n    sourceKey:\n      style: literal\n      name: ${canaryCredential}\nlane:\n  liveness-interval: 660660\n`;

  test("a fresh admission writes only the allowlisted cap and never copies or logs source canaries", async () => {
    const harness = await makeHarness({ label: "ac3-fresh" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, CANARY_SOURCE);
      const dispatched = await dispatchRef(harness, "GH-664");
      expectDispatchSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-664");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = harness.targetOf("GH-664");
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(modeOf(target)).toBe(0o600);
      const targetText = readFileSync(target, "utf8");
      expect(parsedYamlRecord(targetText)).toEqual({
        verify: { [CAP_FIELD]: 987654 },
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
      const warning = warningLineFor(dispatched.stderr, target);
      expect(warning).toBeDefined();
      expect(warning ?? "").toMatch(/\bpresent\b/u);
      expect(warning ?? "").not.toContain("987654");
      expect(warning ?? "").not.toContain(CAP_FIELD);
      expectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("unrelated lane-local values survive projection and an identical cap stays byte-unchanged", async () => {
    const harness = await makeHarness({ label: "ac3-merge" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, CANARY_SOURCE);
      const worktreePath = harness.worktreePathOf("GH-665");
      mkdirSync(dirname(worktreePath), { recursive: true });
      harness.git(harness.repo, ["worktree", "add", "--detach", worktreePath, "main-tools"]);
      writeLocalFile(
        worktreePath,
        harness.brandDir,
        `harness:\n  stores:\n    opencode:\n      databasePath: "/LANE-LOCAL-KEEP-660"\nverify:\n  preflight-max-concurrent-commands: 7\n`,
      );
      const dispatched = await dispatchRef(harness, "GH-665");
      expectDispatchSucceeded(dispatched);
      const target = localPathIn(worktreePath, harness.brandDir);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(modeOf(target)).toBe(0o600);
      const targetText = readFileSync(target, "utf8");
      expect(parsedYamlRecord(targetText)).toEqual({
        harness: { stores: { opencode: { databasePath: "/LANE-LOCAL-KEEP-660" } } },
        verify: { "preflight-max-concurrent-commands": 7, [CAP_FIELD]: 987654 },
      });
      expect(targetText).not.toContain("CANARY");
      const firstWarning = warningLineFor(dispatched.stderr, target);
      expect(firstWarning).toBeDefined();
      expect(firstWarning ?? "").toMatch(/\bpresent\b/u);
      expect(firstWarning ?? "").not.toContain("987654");

      const bytesAfterFirst = readFileSync(target, "utf8");
      const repeated = await harness.run(["dispatch", "GH-665", "--json"]);
      expectDispatchSucceeded(repeated);
      expect(readFileSync(target, "utf8")).toBe(bytesAfterFirst);
      expect(modeOf(target)).toBe(0o600);
      const secondWarning = warningLineFor(repeated.stderr, target);
      expect(secondWarning).toBeDefined();
      expect(secondWarning ?? "").toMatch(/\bunchanged\b/u);
      expect(secondWarning ?? "").not.toContain("987654");
      expectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 AC-04 unsafe and conflicting targets refuse without overwrite", () => {
  test("a conflicting reused lane cap refuses admission and leaves the reused worktree byte-identical", async () => {
    const harness = await makeHarness({ label: "ac4-conflict" });
    try {
      const sourceLocal = writeLocalFile(
        harness.repo,
        harness.brandDir,
        `verify:\n  ${CAP_FIELD}: 1\n`,
      );
      const first = await dispatchRef(harness, "GH-666");
      expectDispatchSucceeded(first);
      const worktreePath = harness.laneWorktreePath("GH-666");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = localPathIn(worktreePath, harness.brandDir);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      const targetBytes = readFileSync(target, "utf8");
      writeFileSync(sourceLocal, `verify:\n  ${CAP_FIELD}: 3\n`);
      const refused = await harness.run(["dispatch", "GH-666", "--json"]);
      expectProvisionRefusal(refused, "conflicting-cap", target);
      expect(readFileSync(target, "utf8")).toBe(targetBytes);
      expect(existsSync(worktreePath)).toBe(true);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        worktreePath,
      );
      expectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a malformed existing lane overlay refuses admission without overwriting or leaving a temporary sibling", async () => {
    const harness = await makeHarness({ label: "ac4-malformed" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const first = await dispatchRef(harness, "GH-667");
      expectDispatchSucceeded(first);
      const worktreePath = harness.laneWorktreePath("GH-667");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = localPathIn(worktreePath, harness.brandDir);
      const malformed = "verify: not-a-mapping\n";
      writeFileSync(target, malformed);
      const refused = await harness.run(["dispatch", "GH-667", "--json"]);
      expectProvisionRefusal(refused, "malformed-existing", target);
      expect(readFileSync(target, "utf8")).toBe(malformed);
      expect(existsSync(worktreePath)).toBe(true);
      expectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a symlinked lane target refuses admission without writing through the link", async () => {
    const harness = await makeHarness({ label: "ac4-symlink" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const first = await dispatchRef(harness, "GH-668");
      expectDispatchSucceeded(first);
      const worktreePath = harness.laneWorktreePath("GH-668");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = localPathIn(worktreePath, harness.brandDir);
      rmSync(target, { force: true });
      const victim = join(harness.root, "victim-660.txt");
      const victimText = "VICTIM-CANARY-660\n";
      writeFileSync(victim, victimText);
      symlinkSync(victim, target);
      expect(lstatSync(target).isSymbolicLink()).toBe(true);
      const refused = await harness.run(["dispatch", "GH-668", "--json"]);
      expectProvisionRefusal(refused, "symlink-target", target);
      expect(readFileSync(victim, "utf8")).toBe(victimText);
      expect(lstatSync(target).isSymbolicLink()).toBe(true);
      expect(existsSync(worktreePath)).toBe(true);
      expectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a tracked lane overlay refuses admission and rolls back only the created worktree", async () => {
    const harness = await makeHarness({
      label: "ac4-tracked",
      trackedLocalOverride: `verify:\n  ${CAP_FIELD}: 1\n`,
    });
    try {
      const worktreePath = harness.worktreePathOf("GH-669");
      const target = localPathIn(worktreePath, harness.brandDir);
      const refused = await dispatchRef(harness, "GH-669");
      expectProvisionRefusal(refused, "tracked-target", target);
      expect(existsSync(target)).toBe(false);
      expect(existsSync(worktreePath)).toBe(false);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).not.toContain(
        worktreePath,
      );
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a tracked lane overlay refuses admission on version-4 and SHA-256 git indices without overwrite", async () => {
    const variants: ReadonlyArray<{
      readonly label: string;
      readonly options: Pick<HarnessOptions, "indexVersion" | "objectFormat">;
    }> = [
      { label: "ac4-tracked-v4", options: { indexVersion: 4 } },
      { label: "ac4-tracked-sha256", options: { objectFormat: "sha256" } },
    ];
    const observed: Array<{
      readonly label: string;
      readonly exitCode: number;
      readonly errorCode: unknown;
      readonly refusal: string;
      readonly sourceBytes: string;
      readonly targetExists: boolean;
      readonly worktreeExists: boolean;
      readonly worktreeRegistered: boolean;
      readonly targetPath: string;
    }> = [];
    for (const variant of variants) {
      const harness = await makeHarness({
        label: variant.label,
        trackedLocalOverride: `verify:\n  ${CAP_FIELD}: 1\n`,
        ...variant.options,
      });
      try {
        const worktreePath = harness.worktreePathOf("GH-669");
        const target = localPathIn(worktreePath, harness.brandDir);
        const sourceBytes = readFileSync(localPathIn(harness.repo, harness.brandDir), "utf8");
        const refused = await dispatchRef(harness, "GH-669");
        observed.push({
          label: variant.label,
          exitCode: refused.exitCode,
          errorCode: errorCodeOf(refused),
          refusal: errorSummaryOf(refused),
          sourceBytes,
          targetExists: existsSync(target),
          worktreeExists: existsSync(worktreePath),
          worktreeRegistered: harness
            .git(harness.repo, ["worktree", "list", "--porcelain"])
            .includes(worktreePath),
          targetPath: target,
        });
      } finally {
        harness.dispose();
      }
    }
    for (const result of observed) {
      expect(result.exitCode, result.label).toBe(1);
      expect(result.errorCode, result.label).toBe("dispatch.session.spawn-failed");
      expect(result.refusal, result.label).toContain("worktree-provision-refused");
      expect(result.refusal, result.label).toContain("tracked-target");
      expect(result.refusal, result.label).toContain(result.targetPath);
      expect(result.sourceBytes, result.label).toBe(`verify:\n  ${CAP_FIELD}: 1\n`);
      expect(result.targetExists, result.label).toBe(false);
      expect(result.worktreeExists, result.label).toBe(false);
      expect(result.worktreeRegistered, result.label).toBe(false);
    }
  }, 120_000);

  test("an unowned lane target refuses admission without overwrite (runs when a foreign uid can be created)", async () => {
    if (!canCreateForeignOwnedFile()) {
      // An unprivileged runner cannot create a file owned by a foreign uid;
      // the adapter-level unowned vector is proved with injected ownership
      // facts in the base-green config-sources suite (TC-05).
      return;
    }
    const harness = await makeHarness({ label: "ac4-unowned" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const first = await dispatchRef(harness, "GH-670");
      expectDispatchSucceeded(first);
      const worktreePath = harness.laneWorktreePath("GH-670");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = localPathIn(worktreePath, harness.brandDir);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      chownSync(target, 65534, 65534);
      const bytes = readFileSync(target, "utf8");
      const refused = await harness.run(["dispatch", "GH-670", "--json"]);
      expectProvisionRefusal(refused, "unowned-target", target);
      expect(readFileSync(target, "utf8")).toBe(bytes);
      expect(existsSync(worktreePath)).toBe(true);
      expectDirectoryEntries(join(worktreePath, harness.brandDir), [
        PROVIDER_PROFILES_CONFIG_FILE,
        LOCAL_FILE,
      ]);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 AC-05 write failure, admission fact and value-free warning", () => {
  test("present, unchanged and absent overlay states emit a bounded warning naming only state and path", async () => {
    const harness = await makeHarness({ label: "ac5-observe" });
    try {
      const sourceLocal = writeLocalFile(
        harness.repo,
        harness.brandDir,
        `verify:\n  ${CAP_FIELD}: 481516\n`,
      );
      const fresh = await dispatchRef(harness, "GH-671");
      expectDispatchSucceeded(fresh);
      const worktree = harness.laneWorktreePath("GH-671");
      expect(worktree).toBeDefined();
      if (worktree === undefined) return;
      const presentTarget = localPathIn(worktree, harness.brandDir);
      expect(existsSync(presentTarget)).toBe(true);
      if (!existsSync(presentTarget)) return;
      expect(modeOf(presentTarget)).toBe(0o600);
      expect(capValueOf(parsedYamlRecord(readFileSync(presentTarget, "utf8")))).toBe(481516);
      const presentWarning = warningLineFor(fresh.stderr, presentTarget);
      expect(presentWarning).toBeDefined();
      expect(presentWarning ?? "").toMatch(/\bpresent\b/u);
      expect(presentWarning ?? "").not.toContain("481516");
      expect(presentWarning ?? "").not.toContain(CAP_FIELD);
      const presentBytes = readFileSync(presentTarget, "utf8");

      const repeated = await harness.run(["dispatch", "GH-671", "--json"]);
      expectDispatchSucceeded(repeated);
      expect(readFileSync(presentTarget, "utf8")).toBe(presentBytes);
      const unchangedWarning = warningLineFor(repeated.stderr, presentTarget);
      expect(unchangedWarning).toBeDefined();
      expect(unchangedWarning ?? "").toMatch(/\bunchanged\b/u);
      expect(unchangedWarning ?? "").not.toContain("481516");

      rmSync(sourceLocal, { force: true });
      const absentRun = await dispatchRef(harness, "GH-672");
      expectDispatchSucceeded(absentRun);
      const absentWorktree = harness.laneWorktreePath("GH-672");
      expect(absentWorktree).toBeDefined();
      if (absentWorktree === undefined) return;
      const absentTarget = localPathIn(absentWorktree, harness.brandDir);
      expect(existsSync(absentTarget)).toBe(false);
      const absentWarning = warningLineFor(absentRun.stderr, absentTarget);
      expect(absentWarning).toBeDefined();
      expect(absentWarning ?? "").toMatch(/\babsent\b/u);
      expect(absentWarning ?? "").not.toContain("481516");
      const resolvedAbsent = resolveCapInDirectory(absentWorktree, harness.brandDir);
      expect(resolvedAbsent?.value).toBe(2);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("the DispatchWorktreeProvisioning overlay admission fact produces one value-free DispatchRunResult warning", async () => {
    const state = createDispatchState("gh660-accept-fact");
    const worktreePath = join(state.root, "lane");
    mkdirSync(worktreePath, { recursive: true });
    const targetPath = localPathIn(worktreePath, ".delivery-os");
    const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
    try {
      const result = await runDispatch({
        store: state.store,
        fenceToken: state.fenceToken,
        harness: scripted.port,
        harnessKind: "opencode",
        descriptor: { kind: "headless", workDirectory: worktreePath, environment: [] },
        prompt: "deliver",
        ref: "GH-673",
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
        // The additive overlay member on the delivered DispatchWorktreeProvisioning
        // worktree success contract (API-3); the cast keeps this carrier runnable
        // on the base tree before the member exists.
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
      const record: JsonRecord = isRecord(result) ? result : {};
      const warnings = Array.isArray(record.warnings)
        ? record.warnings.filter((warning): warning is string => typeof warning === "string")
        : [];
      expect(warnings.length).toBeGreaterThan(0);
      const warning = warningLineFor(warnings.join("\n"), targetPath);
      expect(warning).toBeDefined();
      expect(warning ?? "").toMatch(/\bpresent\b/u);
      expect(warning ?? "").not.toContain(CAP_FIELD);
      expect(warning ?? "").not.toContain("481516");
    } finally {
      state.dispose();
    }
  }, 60_000);

  test("an overlay write failure refuses admission with write-failed, rolls back the created worktree and leaves no partial overlay or temporary sibling", async () => {
    if (ROOT_IS_PRIVILEGED) return;
    const harness = await makeHarness({ label: "ac5-write-fresh" });
    let restoreTimer: ReturnType<typeof setInterval> | undefined;
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const worktreePath = harness.worktreePathOf("GH-674");
      const target = localPathIn(worktreePath, harness.brandDir);
      harness.setOnProvisioningChild(({ args, cwd }) => {
        if (!args.includes("run") || cwd === "") return;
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
      const refused = await dispatchRef(harness, "GH-674");
      expectProvisionRefusal(refused, "write-failed", target);
      expect(errorSummaryOf(refused)).not.toContain("481516");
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

  test("a write failure on a reused worktree refuses admission, leaves the worktree registered and byte-identical and leaves no partial overlay or temporary sibling", async () => {
    if (ROOT_IS_PRIVILEGED) return;
    const harness = await makeHarness({ label: "ac5-write-reuse" });
    let restoreDirectory: (() => void) | undefined;
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const first = await dispatchRef(harness, "GH-675");
      expectDispatchSucceeded(first);
      const worktreePath = harness.laneWorktreePath("GH-675");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const configDirectory = join(worktreePath, harness.brandDir);
      const target = localPathIn(worktreePath, harness.brandDir);
      rmSync(target, { force: true });
      expectDirectoryEntries(configDirectory, [PROVIDER_PROFILES_CONFIG_FILE]);
      chmodSync(configDirectory, 0o500);
      restoreDirectory = () => {
        chmodSync(configDirectory, 0o755);
      };
      const refused = await harness.run(["dispatch", "GH-675", "--json"]);
      expectProvisionRefusal(refused, "write-failed", target);
      expect(existsSync(worktreePath)).toBe(true);
      expect(harness.git(harness.repo, ["worktree", "list", "--porcelain"])).toContain(
        worktreePath,
      );
      restoreDirectory();
      restoreDirectory = undefined;
      expect(existsSync(target)).toBe(false);
      expectDirectoryEntries(configDirectory, [PROVIDER_PROFILES_CONFIG_FILE]);
    } finally {
      restoreDirectory?.();
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 AC-06 missing default, CI, in-checkout and source-unavailable compatibility", () => {
  test("no override writes no overlay and keeps default 2; an existing worktree receives the overlay on its next admission", async () => {
    const harness = await makeHarness({ label: "ac6-missing" });
    try {
      const worktreePath = harness.worktreePathOf("GH-676");
      mkdirSync(dirname(worktreePath), { recursive: true });
      harness.git(harness.repo, ["worktree", "add", "--detach", worktreePath, "main-tools"]);
      const target = localPathIn(worktreePath, harness.brandDir);
      const first = await dispatchRef(harness, "GH-676");
      expectDispatchSucceeded(first);
      expect(existsSync(target)).toBe(false);
      const absentWarning = warningLineFor(first.stderr, target);
      expect(absentWarning).toBeDefined();
      expect(absentWarning ?? "").toMatch(/\babsent\b/u);
      const defaulted = resolveCapInDirectory(worktreePath, harness.brandDir);
      expect(defaulted?.value).toBe(2);
      expect(defaulted?.origin?.layer).toBe("defaults");

      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const second = await harness.run(["dispatch", "GH-676", "--json"]);
      expectDispatchSucceeded(second);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(modeOf(target)).toBe(0o600);
      expect(capValueOf(parsedYamlRecord(readFileSync(target, "utf8")))).toBe(1);
      const next = resolveCapInDirectory(worktreePath, harness.brandDir);
      expect(next?.value).toBe(1);
      expect(next?.origin?.file).toBe(target);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("production under CI=true still reads and projects an eligible repository-local override", async () => {
    const harness = await makeHarness({
      label: "ac6-ci",
      environmentExtra: { CI: "true" },
    });
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const dispatched = await dispatchRef(harness, "GH-677");
      expectDispatchSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-677");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = localPathIn(worktreePath, harness.brandDir);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      expect(modeOf(target)).toBe(0o600);
      expect(capValueOf(parsedYamlRecord(readFileSync(target, "utf8")))).toBe(1);
      const resolved = resolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      const warning = warningLineFor(dispatched.stderr, target);
      expect(warning).toBeDefined();
      expect(warning ?? "").toMatch(/\bpresent\b/u);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("an in-checkout disable-worktrees lane writes no overlay and keeps delivered semantics", async () => {
    const harness = await makeHarness({
      label: "ac6-in-checkout",
      disableWorktrees: true,
    });
    try {
      const sourceLocal = writeLocalFile(
        harness.repo,
        harness.brandDir,
        `verify:\n  ${CAP_FIELD}: 1\n`,
      );
      const sourceBytes = readFileSync(sourceLocal, "utf8");
      const dispatched = await dispatchRef(harness, "GH-678");
      expectDispatchSucceeded(dispatched);
      expect(harness.laneWorktreePath("GH-678")).toBeUndefined();
      const placementPath = harness.worktreePathOf("GH-678");
      expect(existsSync(placementPath)).toBe(false);
      expect(existsSync(localPathIn(placementPath, harness.brandDir))).toBe(false);
      expect(readFileSync(sourceLocal, "utf8")).toBe(sourceBytes);
      expect(dispatched.stderr).not.toContain(localPathIn(placementPath, harness.brandDir));
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("after the source checkout is unavailable the admitted worktree resolves cap 1 from its own overlay with no source policy read", async () => {
    const harness = await makeHarness({ label: "ac6-unavailable" });
    try {
      writeLocalFile(harness.repo, harness.brandDir, `verify:\n  ${CAP_FIELD}: 1\n`);
      const dispatched = await dispatchRef(harness, "GH-679");
      expectDispatchSucceeded(dispatched);
      const worktreePath = harness.laneWorktreePath("GH-679");
      expect(worktreePath).toBeDefined();
      if (worktreePath === undefined) return;
      const target = localPathIn(worktreePath, harness.brandDir);
      expect(existsSync(target)).toBe(true);
      if (!existsSync(target)) return;
      const unavailableSource = join(harness.root, "repo-unavailable");
      rmSync(unavailableSource, { recursive: true, force: true });
      execFileSync("mv", [harness.repo, unavailableSource]);
      expect(existsSync(harness.repo)).toBe(false);

      const resolved = resolveCapInDirectory(worktreePath, harness.brandDir);
      expect(resolved?.value).toBe(1);
      expect(resolved?.origin?.layer).toBe("repository-local");
      expect(resolved?.origin?.file).toBe(target);
      const sources = resolved?.sources ?? [];
      for (const source of sources) {
        const loaded = source.loadedFile?.file;
        if (loaded === undefined) continue;
        expect(loaded.startsWith(`${worktreePath}/`)).toBe(true);
      }
      expect(JSON.stringify(resolved)).not.toContain(harness.repo);

      const configCli = await configGetInDirectory(worktreePath, harness.workingName);
      expect(configCli?.value).toBe(1);
      expect(String(configCli?.origin)).toContain("layer=repository-local");
      expect(String(configCli?.origin)).toContain(target);
      expect(`${configCli?.stdout ?? ""}\n${configCli?.stderr ?? ""}`).not.toContain(harness.repo);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-660 AC-07 security carrier ordering and live invariants", () => {
  test("PH-01 is the first acceptance-author phase owning the carrier as edit-add and later phases treat it read-only", () => {
    expect(existsSync(join(ROOT, ACCEPTANCE_PATH))).toBe(true);
    const contractFile = join(ROOT, CONTRACT_PATH);
    expect(existsSync(contractFile)).toBe(true);
    if (!existsSync(contractFile)) return;
    const contract = parsedYamlRecord(readFileSync(contractFile, "utf8"));
    const work = isRecord(contract.work) ? contract.work : {};
    const phases = Array.isArray(work.phases) ? work.phases.filter(isRecord) : [];
    expect(phases.length).toBeGreaterThan(1);
    const first = phases[0];
    expect(first?.id).toBe("PH-01");
    expect(first?.executor).toBe("acceptance-author");
    const firstPaths = Array.isArray(first?.paths) ? first.paths : [];
    expect(
      firstPaths.some(
        (entry) =>
          isRecord(entry) &&
          entry.path === ACCEPTANCE_PATH &&
          entry.edit === "add" &&
          (entry.access === undefined || entry.access === "read"),
      ),
    ).toBe(true);
    for (const phase of phases.slice(1)) {
      const dependsOn = Array.isArray(phase.dependsOn) ? phase.dependsOn : [];
      expect(dependsOn.length).toBeGreaterThan(0);
      const paths = Array.isArray(phase.paths) ? phase.paths : [];
      for (const entry of paths) {
        const path = typeof entry === "string" ? entry : isRecord(entry) ? entry.path : undefined;
        expect(path).not.toBe(ACCEPTANCE_PATH);
      }
    }
  }, 30_000);

  test("the live secret-read boundary is clean with its five-entry allowlist and one credential-material entry", () => {
    expect(validateSecretReads(ROOT)).toEqual([]);
    expect(scanSecretReads(ROOT)).toEqual([]);
    expect(SECRET_READ_ALLOWLIST).toHaveLength(5);
    expect(
      SECRET_READ_ALLOWLIST.filter((entry) => entry.class === "credential-material"),
    ).toHaveLength(1);
    const sourceText = readFileSync(CONFIG_SOURCE_PATH, "utf8");
    expect(sourceText).not.toMatch(/\bfetch\s*\(/u);
    expect(sourceText).not.toMatch(/child_process/u);
    expect(sourceText).not.toMatch(/\bspawnSync\s*\(/u);
  }, 30_000);

  test("the brand-free ignore glob stays load-bearing and the live ignore-rules check passes", () => {
    const gitignoreLines = readFileSync(join(ROOT, ".gitignore"), "utf8")
      .split("\n")
      .map((line) => line.trim());
    expect(gitignoreLines).toContain(".*/config.local.yaml");
    const result = spawnSync("bun", ["run", join(ROOT, "scripts/checks/ignore-rules.ts")], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    expect(result.status, output).toBe(0);
    expect(output).toContain("five coverage classes");
  }, 30_000);
});
