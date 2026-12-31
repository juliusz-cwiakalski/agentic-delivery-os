/**
 * GH-273 production-composition harness — the real `createProductionComposer`
 * program over a real temporary checkout whose `.git` metadata is fabricated on
 * disk. Only the origin remote is injected (`ProductionCompositionFacts.
 * repositoryFacts.originUrl`); the harness deliberately exposes **no** way to
 * supply a repository root, so every assertion reads the pair the production
 * derivation actually wrote (spec DEC-2, DEC-5; test plan TR-1/TR-2).
 *
 * No `git` binary is spawned and no network call leaves the process: the
 * injected seams record their calls for the purity assertions.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type {
  GitChildRunner,
  GitChildRunnerResult,
} from "../../../../packages/adapters/src/git/index";
import { findGitRoot, nodeRepositoryIo } from "../../../../packages/adapters/src/repo/index";
import { type CliStreams, runCli } from "../../../../packages/cli/src/index";
import { createProductionComposer } from "../../../../packages/cli/src/production";
import { queueGraphDocumentPath, readQueueEntries } from "../../../../packages/core/src/app/queue";
import { resolveBrandIdentity } from "../../../../packages/core/src/branding/index";
import type {
  BrandIdentity,
  CredentialPort,
  HarnessSpawnRunner,
  HarnessSpawnRunnerResult,
  QueueEntryRecord,
  StateStorePort,
} from "../../../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../../../packages/core/src/state/index";
import { streamStarterFromRunner } from "../../harness/stream";
import { cloneScopeFor } from "../../projects/state-scope";

const WORKING_NAME = "delivery-os";
const BASE = join(process.cwd(), "tmp", "tmpdir");

/**
 * The declared provider-profiles configuration the production fixtures install
 * into their checkouts (GH-294 phase 12, F-1): the nomination gate reads the
 * resolved provider configuration at admission, and the profiles branch ships
 * empty by default, so a fixture without a declared branch fails closed at
 * `provider.profile.absent` before the behavior it exercises runs. This
 * minimal branch nominates `base` over the one clear provider, letting each
 * suite reach the credential, preflight, and truth paths it actually pins.
 *
 * GH-404 (review F-6 re-work): the fixture sandboxes that pin the in-checkout
 * delivery shape set the disable-worktrees exception here; the DEFAULT-mode
 * production composition is pinned by
 * tests/behaviour/dispatch-production-worktree.test.ts, which builds its own
 * default-mode document (no exception flag) and does not consume this
 * fixture's document.
 */
export const PROVIDER_PROFILES_CONFIG_FILE = "config.yaml";

/**
 * The DEFAULT-mode document (review F-6): the delivered provider profiles
 * WITHOUT the disable-worktrees exception — the worktree-lane default
 * composition. Suites pinning the in-checkout shape keep
 * `PROVIDER_PROFILES_CONFIG` (the exception); default-mode suites write this
 * document instead.
 */
export const DEFAULT_MODE_PROVIDER_PROFILES_CONFIG = `provider:
  defaultChain: default
  credentials:
    provider-a:
      sourceKey:
        style: literal
        name: PROVIDER_A_KEY
  entries:
    provider-a:
      class: subscription
  chains:
    default:
      entries:
        - provider-a
      allowPaidFallback: false
  profiles:
    tiers:
      build: {}
    profiles:
      base:
        tier: build
        providers:
          - provider-a
        seats:
          pm:
            model: provider-a/model-large
            pacingClass: judgment
            capability: text-only
    preferenceChain:
      base: base
      fallbacks: []
`;

export const PROVIDER_PROFILES_CONFIG = `provider:
  defaultChain: default
  credentials:
    provider-a:
      sourceKey:
        style: literal
        name: PROVIDER_A_KEY
  entries:
    provider-a:
      class: subscription
  chains:
    default:
      entries:
        - provider-a
      allowPaidFallback: false
  profiles:
    tiers:
      build: {}
    profiles:
      base:
        tier: build
        providers:
          - provider-a
        seats:
          pm:
            model: provider-a/model-large
            pacingClass: judgment
            capability: text-only
    preferenceChain:
      base: base
      fallbacks: []
lane:
  disable-worktrees: true
`;

/** Install the declared profiles configuration into a checkout (idempotent). */
export const writeProviderProfilesConfig = (checkoutDirectory: string): string => {
  const brand = resolveBrandIdentity({ workingName: WORKING_NAME });
  if (!brand.ok) throw new Error("brand resolution failed");
  const directory = join(checkoutDirectory, brand.value.configDirectoryName);
  mkdirSync(directory, { recursive: true });
  const file = join(directory, PROVIDER_PROFILES_CONFIG_FILE);
  writeFileSync(file, PROVIDER_PROFILES_CONFIG);
  return file;
};

/** One `.git` metadata helper: a directory, or a linked-worktree `.git` file. */
export type Checkout = {
  readonly directory: string;
  readonly commonDir: string;
};

/** Create a normal checkout directory carrying only the declared origin. */
export const makeCheckout = (
  parent: string,
  name: string,
  originUrl: string | undefined,
): Checkout => {
  const directory = join(parent, name);
  const commonDir = join(directory, ".git");
  mkdirSync(commonDir, { recursive: true });
  writeFileSync(join(commonDir, "HEAD"), "ref: refs/heads/main\n");
  if (originUrl !== undefined) {
    writeFileSync(join(commonDir, "config"), `[remote "origin"]\n\turl = ${originUrl}\n`);
  }
  writeProviderProfilesConfig(directory);
  return { directory, commonDir };
};

/** Create a nested directory inside the checkout (no `.git` of its own). */
export const makeNestedDirectory = (checkout: string, ...segments: readonly string[]): string => {
  const directory = join(checkout, ...segments);
  mkdirSync(directory, { recursive: true });
  return directory;
};

/**
 * Create a linked worktree whose `.git` is a file pointing at the main
 * checkout's `.git/worktrees/<name>`, with `commondir` and `HEAD` exactly as
 * `tests/behaviour/status-repository.test.ts` builds it.
 */
export const makeLinkedWorktree = (
  parent: string,
  label: string,
  originUrl: string,
): { readonly main: Checkout; readonly root: string } => {
  const main = makeCheckout(parent, `${label}-main`, originUrl);
  const root = join(parent, `${label}-worktree`);
  mkdirSync(root, { recursive: true });
  const gitDir = join(main.commonDir, "worktrees", "linked");
  writeFileSync(join(root, ".git"), `gitdir: ${gitDir}\n`);
  mkdirSync(gitDir, { recursive: true });
  writeFileSync(join(gitDir, "commondir"), "../..\n");
  writeFileSync(join(gitDir, "HEAD"), "ref: refs/heads/main\n");
  return { main, root };
};

/**
 * Create a directory outside every git work tree, so `findGitRoot` cannot
 * ascend into this repository's own checkout. The OS temp root is the primary
 * choice; when the environment points `TMPDIR` inside the repository (the
 * aggregate gate's repo-local temp), the repository's parent directory is the
 * same-filesystem fallback and is still outside the work tree.
 */
export const makeNonCheckoutDirectory = (label: string): string => {
  const candidates = [
    tmpdir(),
    dirname(process.cwd()),
    "/tmp/opencode",
    resolve(process.cwd(), "..", ".."),
  ];
  for (const parent of candidates) {
    const directory = mkdtempSync(join(parent, `gh273-${label}-`));
    if (findGitRoot(directory, nodeRepositoryIo()) === undefined) return directory;
    rmSync(directory, { recursive: true, force: true });
  }
  throw new Error(`no directory outside every git work tree is available for the ${label} fixture`);
};

/** The origin URL written into a fabricated `.git/config`. */
export const originOfConfig = (configText: string): string | undefined => {
  const match = /\[remote "origin"\]\s*\n\s*url = (.+)/u.exec(configText);
  return match?.[1]?.trim();
};

/** One recorded external call, for the pure-path assertions. */
export type RecordedSpawn = { readonly file: string; readonly args: readonly string[] };
export type RecordedTransport = { readonly url: string; readonly method: string };
export type RecordedGit = { readonly file: string; readonly args: readonly string[] };

export type ProductionQueueHarness = {
  readonly brand: BrandIdentity;
  readonly home: string;
  readonly stateDirectory: string;
  readonly workingDirectory: string;
  readonly store: StateStorePort;
  readonly spawns: readonly RecordedSpawn[];
  readonly transportCalls: readonly RecordedTransport[];
  readonly gitCalls: readonly RecordedGit[];
  readonly run: (argv: readonly string[]) => Promise<{
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope?: Record<string, unknown>;
  }>;
  /** The verified queue ledger entries, oldest first. */
  readonly ledgerEntries: () => readonly QueueEntryRecord[];
  /** The derived queue graph document bytes, when one was written. */
  readonly graphDocument: () => string | undefined;
  readonly dispose: () => void;
};

export type ProductionQueueHarnessOptions = {
  readonly label: string;
  /** The real working directory the production composer resolves the root from. */
  readonly workingDirectory: string;
  /** The only injected repository fact: the origin remote (no root member exists). */
  readonly originUrl?: string;
  /** Re-open an existing home/state root (replay and ledger reads). */
  readonly home?: string;
  /**
   * Programmable `/issues/<id>` answer for the reconcile read bridge (GH-292
   * TC-QLC-083). Absent keeps the delivered default: one 200 open issue.
   */
  readonly issueAnswer?: (issueNumber: string) => {
    readonly status: number;
    readonly body: Record<string, unknown>;
  };
  /** A recorder for the post-collection withhold; defaults to a no-op. */
  readonly dispatchDelay?: (
    ms: number,
    reason: "claim-fence" | "tracker-ladder" | "terminate-grace",
  ) => Promise<void>;
  /**
   * GH-495 AC-05: the one moving clock the composition and every run read, so a
   * peak-park resume reaches its window end deterministically. Absent keeps the
   * delivered fixed instant `2026-11-08T10:00:00.000Z`.
   */
  readonly clock?: { readonly nowMs: () => number; readonly nowIso: () => string };
  /**
   * GH-495 AC-05: the injected cadence wait. A fixture advances the same clock
   * by the waited amount, so the resume half never holds the real timer.
   */
  readonly runCadenceWait?: (cadenceMs: number) => {
    readonly promise: Promise<void>;
    readonly cancel: () => void;
  };
  /**
   * GH-421 RFIND-40: the composition's own process identity. Supplying it turns
   * on the lane-owner record so a dispatch invocation appends active and
   * terminal dispatch.lane records (absent keeps the pre-change no-owner path).
   */
  readonly processId?: number;
};

const resolvingCredentials: CredentialPort = {
  resolve: () => ({ ok: true, material: { value: "synthetic-queue-read" } }),
};

/** Compose the real production program over a real working directory. */
export const createProductionQueueHarness = (
  options: ProductionQueueHarnessOptions,
): ProductionQueueHarness => {
  const brandResult = resolveBrandIdentity({ workingName: WORKING_NAME });
  if (!brandResult.ok) throw new Error("brand resolution failed");
  const brand = brandResult.value;
  mkdirSync(BASE, { recursive: true });
  const ownedHome = options.home === undefined;
  const home = options.home ?? mkdtempSync(join(BASE, `gh273-${options.label}-`));
  // The two-layer scope: the host root is the home default (no override is
  // injected here), and every store artifact lives under the derived project
  // root of the checkout this harness composes (GH-288 F-1).
  const hostRoot = join(home, brand.stateDirectoryName);
  const stateDirectory = cloneScopeFor({
    cwd: options.workingDirectory,
    hostRoot,
    home,
    brand,
  }).scope.stateLocation;
  const spawns: RecordedSpawn[] = [];
  const transportCalls: RecordedTransport[] = [];
  const gitCalls: RecordedGit[] = [];
  const spawnRunner: HarnessSpawnRunner = async (file, args): Promise<HarnessSpawnRunnerResult> => {
    spawns.push({ file, args });
    return {
      stdout: JSON.stringify({
        session: { id: "ses-gh273" },
        result: { completion: "complete" },
      }),
      stderr: "",
      status: 0,
      timedOut: false,
    };
  };
  const gitRunner: GitChildRunner = async (file, args): Promise<GitChildRunnerResult> => {
    gitCalls.push({ file, args });
    return { stdout: "", stderr: "git is not available in this suite", status: 1, timedOut: false };
  };
  /**
   * GH-495 AC-05: the one clock the composition and every run read, so an
   * injected moving clock advances both. Absent keeps the delivered instant.
   */
  const clock = options.clock ?? {
    nowMs: () => Date.parse("2026-11-08T10:00:00.000Z"),
    nowIso: () => "2026-11-08T10:00:00.000Z",
  };
  const program = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: {
      HOME: home,
      PATH: "/synthetic/bin:/synthetic/usr/bin",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
    },
    cwd: options.workingDirectory,
    homeDirectory: home,
    workingName: WORKING_NAME,
    repositoryFacts: {
      ...(options.originUrl === undefined ? {} : { originUrl: options.originUrl }),
    },
    dispatchDelay: options.dispatchDelay ?? (async () => {}),
    clock,
    ...(options.runCadenceWait === undefined ? {} : { runCadenceWait: options.runCadenceWait }),
    harnessSpawnRunner: spawnRunner,
    harnessSpawnStarter: streamStarterFromRunner(spawnRunner),
    ...(options.processId === undefined ? {} : { processId: options.processId }),
    credentials: resolvingCredentials,
    githubTransport: {
      send: async (request) => {
        transportCalls.push({ url: request.url, method: request.method });
        // The admission preflight performs one bounded work-item read; the queue
        // add path itself never reaches the provider. The reconcile read bridge
        // (GH-292) reads the same per-issue endpoint through the same client.
        if (request.url.includes("/issues/")) {
          if (options.issueAnswer === undefined) {
            return {
              status: 200,
              body: { number: 1, title: "Queue fixture", state: "open", labels: [] },
            };
          }
          const asked = /\/issues\/([^/?]+)(\/|$)/.exec(request.url)?.[1];
          const answer = options.issueAnswer(asked === undefined ? "" : decodeURIComponent(asked));
          return { status: answer.status, body: answer.body };
        }
        throw new Error("the queue path must not call the provider transport");
      },
    },
    gitChildRunner: gitRunner,
  })(brand);
  const store = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  let runOrdinal = 0;
  const run = async (argv: readonly string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
    };
    runOrdinal += 1;
    const exitCode = await runCli(argv, streams, {
      brand,
      clock: { now: () => clock.nowMs() },
      newRunId: () => `run-gh273-${String(runOrdinal)}`,
      secrets: [],
      program,
    });
    const stdout = out.join("");
    const stderr = err.join("");
    const trimmed = stdout.trim();
    const envelope =
      trimmed.startsWith("{") && trimmed.endsWith("}")
        ? (JSON.parse(trimmed) as Record<string, unknown>)
        : undefined;
    return {
      exitCode,
      stdout,
      stderr,
      ...(envelope === undefined ? {} : { envelope }),
    };
  };
  const ledgerEntries = (): readonly QueueEntryRecord[] => {
    const read = readQueueEntries(store);
    if (!read.ok) throw new Error(`queue ledger read failed: ${read.code}`);
    return read.records;
  };
  const graphDocument = (): string | undefined => {
    try {
      return readFileSync(queueGraphDocumentPath(store.identity), "utf8");
    } catch {
      return undefined;
    }
  };
  const dispose = (): void => {
    if (ownedHome) rmSync(home, { recursive: true, force: true });
  };
  return {
    brand,
    home,
    stateDirectory,
    workingDirectory: options.workingDirectory,
    store,
    spawns,
    transportCalls,
    gitCalls,
    run,
    ledgerEntries,
    graphDocument,
    dispose,
  };
};

/** Create a fresh home under the repository-local temp tree. */
export const makeHarnessHome = (label: string): string => {
  mkdirSync(BASE, { recursive: true });
  return mkdtempSync(join(BASE, `gh273-${label}-`));
};

/** Remove a home created outside the harness (same-home replay helpers). */
export const removeHome = (home: string): void => {
  rmSync(home, { recursive: true, force: true });
};

/** The checkout root a fabricated `.git` describes (for expected assertions). */
export const checkoutRootOf = (checkout: Checkout): string => checkout.directory;

/** Write a `.git/config` origin into an existing checkout. */
export const setCheckoutOrigin = (checkout: Checkout, originUrl: string): void => {
  mkdirSync(dirname(join(checkout.commonDir, "config")), { recursive: true });
  writeFileSync(join(checkout.commonDir, "config"), `[remote "origin"]\n\turl = ${originUrl}\n`);
};
