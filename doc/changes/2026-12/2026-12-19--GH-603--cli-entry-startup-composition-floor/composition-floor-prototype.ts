#!/usr/bin/env bun
/**
 * GH-603 one-command-at-a-time composition-floor prototype (change-folder discovery artifact).
 *
 * Composes ONE prompt-required command at a time from only the needs the census
 * declares for that command (`CLASSIFICATIONS` in command-needs-census.ts), with
 * NO other command runtimes and WITHOUT importing the full production composer
 * (`packages/cli/src/production.ts` is deliberately never imported).
 *
 * Supported measured commands: `status --json` (the read verb) and
 * `events list --json` (the light command).
 *
 * Usage:
 *   bun run composition-floor-prototype.ts [--measure] status --json
 *   bun run composition-floor-prototype.ts [--measure] events list --json
 *
 * `--measure` captures the CLI output in memory and prints one JSON measurement
 * object on stdout (stages, exit code, peak RSS, need set). Without `--measure`
 * it runs the composed command and writes the normal CLI output.
 */

type Category =
  | "state-store"
  | "configuration"
  | "credentials"
  | "transport-network"
  | "repository-git"
  | "filesystem-paths"
  | "clock-ids"
  | "process-supervisor"
  | "harness-session"
  | "tracker"
  | "core-taxonomy";

const CATEGORY_LIST: readonly Category[] = [
  "state-store",
  "configuration",
  "credentials",
  "transport-network",
  "repository-git",
  "filesystem-paths",
  "clock-ids",
  "process-supervisor",
  "harness-session",
  "tracker",
  "core-taxonomy",
];

const t0 = performance.now();
const rawArgs = process.argv.slice(2);
const measure = rawArgs[0] === "--measure";
const argv = measure ? rawArgs.slice(1) : rawArgs;
const commandName = argv[0];

type Sink = { write(chunk: string): void };
const chunks: string[] = [];
const errChunks: string[] = [];
const captureStdout: Sink = { write: (chunk) => void chunks.push(chunk) };
const captureStderr: Sink = { write: (chunk) => void errChunks.push(chunk) };
const liveStdout: Sink = { write: (chunk) => void process.stdout.write(chunk) };
const liveStderr: Sink = { write: (chunk) => void process.stderr.write(chunk) };
const streams = measure
  ? { stdout: captureStdout, stderr: captureStderr }
  : { stdout: liveStdout, stderr: liveStderr };

const CLI = new URL("../../../../packages/cli/src/", import.meta.url).pathname;

const runEvents = async () => {
  const [indexMod, brandingMod, eventsMod, censusMod] = await Promise.all([
    import(`${CLI}index.ts`),
    import("@delivery-os/core/branding"),
    import(`${CLI}commands/events.ts`),
    import("./command-needs-census.ts"),
  ]);
  const moduleLoadEnd = performance.now();
  const brand = brandingMod.resolveBrandIdentity({ workingName: "jaiship" });
  if (!brand.ok) throw new Error("brand resolution failed");
  const composeEnd = (() => {
    const definition = eventsMod.createEventsCommandDefinition({});
    const program = { commands: { events: definition } };
    const names = Object.keys(program.commands);
    if (names.length !== 1 || names[0] !== "events") {
      throw new Error(`prototype composed unexpected commands: ${names.join(",")}`);
    }
    return { program, at: performance.now() };
  })();
  const exitCode = await indexMod.runCli(argv, streams, {
    brand: brand.value,
    clock: { now: () => Date.now() },
    newRunId: () => globalThis.crypto.randomUUID(),
    secrets: indexMod.createSecretRegistry([]),
    program: composeEnd.program,
  });
  const runEnd = performance.now();
  const needs = censusMod.CLASSIFICATIONS.events?.needs ?? [];
  const included = needs.filter((need: Category) => need === "core-taxonomy");
  const excluded = CATEGORY_LIST.filter((need) => !included.includes(need));
  return {
    command: "events list --json",
    exitCode,
    needs,
    includedNeeds: included,
    excludedNeeds: excluded,
    composedCommands: ["events"],
    moduleLoadMs: moduleLoadEnd - t0,
    composeMs: composeEnd.at - moduleLoadEnd,
    runMs: runEnd - composeEnd.at,
    totalMs: runEnd - t0,
    peakRssBytes: process.resourceUsage().maxRSS * 1024,
    stdoutBytes: chunks.join("").length,
    stderrBytes: errChunks.join("").length,
  };
};

const runStatus = async () => {
  const [
    indexMod,
    brandingMod,
    statusMod,
    repoMod,
    fileMod,
    credentialsMod,
    githubMod,
    coreMod,
    providerMod,
    stateMod,
    censusMod,
  ] = await Promise.all([
    import(`${CLI}index.ts`),
    import("@delivery-os/core/branding"),
    import(`${CLI}commands/status.ts`),
    import("@delivery-os/adapters/repo"),
    import("@delivery-os/adapters/file"),
    import("@delivery-os/adapters/credentials"),
    import("@delivery-os/adapters/github"),
    import("@delivery-os/core"),
    import("@delivery-os/core/provider"),
    import("@delivery-os/core/state"),
    import("./command-needs-census.ts"),
  ]);
  const moduleLoadEnd = performance.now();
  const brandResolved = brandingMod.resolveBrandIdentity({ workingName: "jaiship" });
  if (!brandResolved.ok) throw new Error("brand resolution failed");
  const brand = brandResolved.value;
  const environment: Record<string, string | undefined> = { ...process.env };
  const cwd = process.cwd();
  const homeDirectory = environment.HOME ?? "";
  const fs = fileMod.nodeFileSystemFacts();
  const repoIo = repoMod.nodeRepositoryIo();
  const gitRoot = repoMod.findGitRoot(cwd, repoIo);

  // configuration need: acquired project/user/system files resolved through the delivered resolver.
  const acquired = fileMod.acquireFileConfig({
    platform: fileMod.runtimePlatform(),
    homeDirectory,
    environment,
    ...(gitRoot === undefined ? {} : { gitRoot }),
    enableSystemConfig: true,
    enableUserConfig: true,
    enableProjectLocalConfig: true,
    configurationDirectoryName: brand.configDirectoryName,
    fs,
  });
  const resolvedConfig = acquired.ok ? coreMod.resolveConfig({ sources: acquired.sources }) : undefined;
  const readProviderConfig = () => {
    if (!acquired.ok) {
      return { ok: false as const, reason: "config-invalid" as const, failureCode: acquired.error.code };
    }
    if (resolvedConfig === undefined || !resolvedConfig.ok) {
      return {
        ok: false as const,
        reason: "config-invalid" as const,
        failureCode: resolvedConfig?.error.code ?? "config.value.invalid",
      };
    }
    const parsed = providerMod.parseAndValidateProviderConfiguration(resolvedConfig.value.values);
    if (!parsed.ok) {
      return { ok: false as const, reason: "config-invalid" as const, failureCode: parsed.error.code };
    }
    return { ok: true as const, config: parsed.config };
  };

  // state-store need: one local node-edge JSONL store under a prototype state directory.
  const stateDirectory = `${homeDirectory}/${brand.stateDirectoryName}/gh603-prototype`;
  const store = stateMod.createStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: stateMod.STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: stateMod.createNodeStateEdge() },
  );

  // credentials + transport-network + tracker needs: real adapters, lazily exercised only on a GitHub remote.
  const credentials = credentialsMod.createEnvironmentCredentialPort({ environment, brand });
  const transport = githubMod.createGithubNativeTransport();
  const reference = {
    referenceName: "github-read",
    sourceKey: { style: "literal" as const, name: "GITHUB_TOKEN" },
  };
  const instance = {
    instanceName: "vcs-github",
    systemKind: "vcs" as const,
    baseUrl: "https://api.github.com",
    authMethod: { mechanism: "credential-reference" as const, reference },
  };
  const localContextPath = `${cwd}/.ai/local/pm-context.yaml`;
  const nowIso = () => new Date().toISOString();
  const nowMs = () => Date.now();
  let target: { owner: string; name: string } | undefined;
  const refusal = {
    ok: false as const,
    reason: "credential-unavailable" as const,
    failureCode: "config.credential.missing",
  };
  const clientFor = (repositoryTarget: { owner: string; name: string }) =>
    githubMod.createGitHubClient({
      instance,
      credentials,
      repository: repositoryTarget,
      transport,
    });
  const readRepository = () => {
    const facts = repoMod.readRepositoryFacts({ cwd, io: repoIo });
    const parsed = repoMod.parseGitHubRemote(facts.originUrl);
    if (parsed.ok) {
      target = { owner: parsed.owner, name: parsed.name };
      return {
        binding: {
          state: "observed" as const,
          host: "github.com" as const,
          owner: parsed.owner,
          name: parsed.name,
          remoteName: "origin",
        },
        head: facts.head,
      };
    }
    target = undefined;
    return { binding: { state: "unavailable" as const, reason: parsed.reason }, head: facts.head };
  };
  const admitted = instance.systemKind === "vcs" && instance.authMethod.mechanism === "credential-reference";
  const runtime = {
    readRepository,
    readWorkItems: async (repositoryTarget: { owner: string; name: string }, limit: number) => {
      if (!admitted) return refusal;
      const result = await clientFor(repositoryTarget).listWorkItems(limit);
      return result.ok
        ? {
            ok: true as const,
            items: result.value.items,
            pageItemCount: result.value.pageItemCount,
            availability: {
              ownerHandBacks: "available" as const,
              blockedDependencies: "unavailable" as const,
              stalls: "available" as const,
              hygiene: "available" as const,
              epicMembership: "available" as const,
              storyPoints: "available" as const,
              inSprint: "available" as const,
            },
          }
        : { ok: false as const, reason: "read-failed" as const, failureCode: result.code };
    },
    readDeliveryRequests: async (repositoryTarget: { owner: string; name: string }, limit: number) => {
      if (!admitted) return refusal;
      const result = await clientFor(repositoryTarget).listDeliveryRequests(limit);
      return result.ok
        ? {
            ok: true as const,
            items: result.value.items,
            pageItemCount: result.value.pageItemCount,
            availability: {
              state: "available" as const,
              refs: "available" as const,
              reviewState: "unavailable" as const,
              reviewThreads: "unavailable" as const,
            },
          }
        : { ok: false as const, reason: "read-failed" as const, failureCode: result.code };
    },
    readPipelineRuns: async (sha: string, limit?: number) => {
      if (!admitted) return refusal;
      if (target === undefined) return { ok: false as const, reason: "not-configured" as const };
      const result = await clientFor(target).readPipelineRun(sha, limit);
      return result.ok
        ? { ok: true as const, items: result.value.items, pageItemCount: result.value.pageItemCount }
        : { ok: false as const, reason: "read-failed" as const, failureCode: result.code };
    },
    readProviderConfig,
    readProviderParks: (now: number) => {
      const parks = providerMod.readProviderParkViews(store, now);
      return parks.ok
        ? { ok: true as const, parks: parks.value }
        : { ok: false as const, reason: "state-unreadable" as const, failureCode: parks.error.code };
    },
    readLocalContext: () => fileMod.readLocalPmContext({ path: localContextPath, fs }),
    readBlockers: () => {
      const read = stateMod.readBlockerLedger(store);
      return read.ok
        ? { ok: true as const, value: read.value }
        : { ok: false as const, reason: "state-unreadable" as const, failureCode: read.error.code };
    },
    nowIso,
    nowMs,
  };
  const definition = statusMod.createStatusCommandDefinition(runtime as never);
  const program = { commands: { status: definition } };
  const names = Object.keys(program.commands);
  if (names.length !== 1 || names[0] !== "status") {
    throw new Error(`prototype composed unexpected commands: ${names.join(",")}`);
  }
  const composeEnd = performance.now();
  const exitCode = await indexMod.runCli(argv, streams, {
    brand,
    clock: { now: () => Date.now() },
    newRunId: () => globalThis.crypto.randomUUID(),
    secrets: indexMod.createSecretRegistry([]),
    program,
  });
  const runEnd = performance.now();
  const needs = censusMod.CLASSIFICATIONS.status?.needs ?? [];
  const realized: Category[] = [
    "state-store",
    "configuration",
    "credentials",
    "transport-network",
    "repository-git",
    "filesystem-paths",
    "clock-ids",
    "tracker",
  ];
  const included = needs.filter((need: Category) => realized.includes(need));
  const excluded = CATEGORY_LIST.filter((need) => !included.includes(need));
  return {
    command: "status --json",
    exitCode,
    needs,
    includedNeeds: included,
    excludedNeeds: excluded,
    composedCommands: ["status"],
    moduleLoadMs: moduleLoadEnd - t0,
    composeMs: composeEnd - moduleLoadEnd,
    runMs: runEnd - composeEnd,
    totalMs: runEnd - t0,
    peakRssBytes: process.resourceUsage().maxRSS * 1024,
    stdoutBytes: chunks.join("").length,
    stderrBytes: errChunks.join("").length,
  };
};

const main = async (): Promise<void> => {
  if (commandName === "events" && argv[1] === "list") {
    const result = await runEvents();
    if (measure) process.stdout.write(`${JSON.stringify(result)}\n`);
    else process.exitCode = result.exitCode;
    return;
  }
  if (commandName === "status") {
    const result = await runStatus();
    if (measure) process.stdout.write(`${JSON.stringify(result)}\n`);
    else process.exitCode = result.exitCode;
    return;
  }
  process.stderr.write(
    "usage: composition-floor-prototype.ts [--measure] (status --json | events list --json)\n",
  );
  process.exitCode = 2;
};

await main();
