/**
 * The Node-hosted MCP serve entry (F-1, DEC-1, DEC-2).
 *
 * This is the mcp composition root and the only module in the surface that may
 * touch a runtime API: it reads the process environment exactly once at
 * startup, wires the adapter subpaths and the core state/engines the way the
 * CLI edge composes them, and owns the stdio transport edge. Every exit is
 * delegated to `lifecycle.ts`; tool outcomes never choose an exit.
 *
 * No `bin` field ships, no installer entry is registered, and nothing
 * user-installable is produced (DEC-2). The declared `./serve` export is the
 * process entry the portability smoke resolves from the manifest.
 */
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import {
  acquireFileConfig,
  createContractFileStore,
  duplicateKeyField,
  ensureProjectIdentityMarkerText,
  nodeFileSystemFacts,
  nodeOwnerHoldMarkerFileSystem,
  nodePmNotesFileSystemFacts,
  parseContractYaml,
  readCiWorkflowJobNames,
  readCommittedConfigDocument,
  readLocalPmContext,
  readOwnerHoldMarker,
  readPmNotesText,
  readProjectIdentityMarker,
  runtimePlatform,
} from "@delivery-os/adapters/file";
import {
  nodeRepositoryIo,
  parseGitHubRemote,
  readCheckoutIdentity,
  readRepositoryFacts,
} from "@delivery-os/adapters/repo";
import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
} from "@delivery-os/adapters/service";
import {
  createStateServiceClient,
  createUnavailableStateStore,
  decideStateServiceComposition,
  deriveWorkflowShape,
  parseContractDocument,
  resolveCloneScope,
  daemonScopeDigest,
  resolveOwnerHoldFact,
  type StateScopeRoots,
  stateScopeRoots,
  stateServiceAvailability,
  suiteMapReadOfDocument,
} from "@delivery-os/core";
import { resolveBrandIdentity } from "@delivery-os/core/branding";
import type {
  BrandIdentity,
  OwnerHoldFact,
  StateServiceClientTransportPort,
  StateStorePort,
  WorkflowShape,
} from "@delivery-os/core/contracts";
import {
  renderPriorIdentityNotice,
  resolveWorkingNameOverride,
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_LOCK_NAME,
  STATE_SERVICE_SOCKET_NAME,
} from "@delivery-os/core/contracts";
import { readProviderParkViews } from "@delivery-os/core/provider";
import {
  createNodeStateEdge,
  createStateStore,
  readBlockerLedger,
  readChangeTransitionsTolerant,
} from "@delivery-os/core/state";
import type { GateReportRegistryRead, GateReportToolRuntime } from "./commands/gate-report.js";
import type { StatusToolRuntime } from "./commands/status.js";
import { createToolset, type Toolset } from "./commands/toolset.js";
import type { VerifyArtifactToolRuntime, VerifyPmNotesRead } from "./commands/verify-artifact.js";
import { type LifecycleDiagnostics, type LifecycleOutcome, runLifecycle } from "./lifecycle.js";
import { runProtocol } from "./output/protocol.js";

const DEFAULT_WORKING_NAME = "jaiship";
const SERVER_VERSION = "0.0.0";

const diagnostics: LifecycleDiagnostics = {
  write: (line) => {
    process.stderr.write(line);
  },
};

const configurationOutcome = (detail: string): LifecycleOutcome => ({
  kind: "configuration",
  detail,
});

type BrandResolution =
  | { readonly ok: true; readonly brand: BrandIdentity }
  | { readonly ok: false; readonly outcome: LifecycleOutcome };

export const resolveServeBrand = (
  environment: Readonly<Record<string, string | undefined>>,
): BrandResolution => {
  const base = resolveBrandIdentity({ workingName: DEFAULT_WORKING_NAME });
  if (!base.ok) {
    return { ok: false, outcome: configurationOutcome(`${base.error.field}:${base.error.code}`) };
  }
  const resolution = resolveWorkingNameOverride({
    environment,
    environmentPrefix: base.value.environmentPrefix,
  });
  if (resolution.channel === "prior" || resolution.channel === "pre-freeze") {
    diagnostics.write(
      `${renderPriorIdentityNotice({
        reason: "override-read",
        priorLocation:
          resolution.channel === "prior" ? resolution.priorVariable : resolution.preFreezeVariable,
        currentLocation: resolution.currentVariable,
      })}
`,
    );
  }
  const input =
    resolution.override === undefined
      ? { workingName: DEFAULT_WORKING_NAME }
      : { workingName: DEFAULT_WORKING_NAME, override: resolution.override };
  const branded = resolveBrandIdentity(input);
  return branded.ok
    ? { ok: true, brand: branded.value }
    : { ok: false, outcome: configurationOutcome(`${branded.error.field}:${branded.error.code}`) };
};

const buildStatusRuntime = (
  cwd: string,
  store: ReturnType<typeof createStateStore>,
  readOwnerHold: () => OwnerHoldFact,
): StatusToolRuntime => ({
  readRepository: () => {
    const facts = readRepositoryFacts({ cwd, io: nodeRepositoryIo() });
    const parsed = parseGitHubRemote(facts.originUrl);
    return parsed.ok
      ? {
          binding: {
            state: "observed",
            host: "github.com",
            owner: parsed.owner,
            name: parsed.name,
            remoteName: "origin",
          },
          head: facts.head,
        }
      : { binding: { state: "unavailable", reason: parsed.reason }, head: facts.head };
  },
  readWorkItems: async () => ({ ok: false, reason: "not-configured" }),
  readDeliveryRequests: async () => ({ ok: false, reason: "not-configured" }),
  readPipelineRuns: async () => ({ ok: false, reason: "not-configured" }),
  readProviderConfig: () => ({ ok: false, reason: "provider-chain-unresolved" }),
  readOwnerHold,
  readProviderParks: (nowMs) => {
    // The same verified-park fold the CLI status edge composes (review F-2):
    // the store is already built and read successfully for verify/gates here,
    // so the parks section reports its real state instead of a hardwired
    // `state.store.unknown`.
    const parks = readProviderParkViews(store, nowMs);
    if (!parks.ok) {
      return { ok: false, reason: "state-unreadable", failureCode: parks.error.code };
    }
    return { ok: true, parks: parks.value };
  },
  readLocalContext: () =>
    readLocalPmContext({
      path: `${cwd}/.ai/local/pm-context.yaml`,
      fs: nodeFileSystemFacts(),
    }),
  readBlockers: () => {
    // The same verified blocker-ledger read the CLI status edge composes; a
    // failed or torn read stays digest evidence, never a tool failure.
    const read = readBlockerLedger(store);
    return read.ok
      ? { ok: true, value: read.value }
      : { ok: false, reason: "state-unreadable", failureCode: read.error.code };
  },
  nowIso: () => new Date().toISOString(),
  nowMs: () => Date.now(),
});

const registryRead = (
  store: ReturnType<typeof createStateStore>,
  changeRef: string,
): GateReportRegistryRead => {
  const read = readChangeTransitionsTolerant(store, changeRef);
  if (!read.ok) return { ok: false, error: read.error };
  return {
    ok: true,
    present: read.value.present,
    verifiedEmpty: read.value.verifiedEmpty,
    transitions: read.value.transitions,
    recordCount: read.value.evidence.recordCount,
  };
};

const pmNotesRead = (cwd: string, changeRef: string): VerifyPmNotesRead =>
  readPmNotesText({
    changeRef,
    changesDirectory: `${cwd}/doc/changes`,
    fs: nodePmNotesFileSystemFacts(),
  });

/** The one contract YAML port the serve composition parses a stored contract with. */
const contractYamlParse = (
  text: string,
):
  | { readonly ok: true; readonly value: unknown }
  | {
      readonly ok: false;
      readonly reason: "parse" | "duplicate-key";
      readonly field?: string;
    } => {
  const parsed = parseContractYaml(text, "repository-committed", "contract");
  if (parsed.ok) return { ok: true, value: parsed.facts.values };
  const duplicate = duplicateKeyField(text);
  return duplicate === undefined
    ? { ok: false, reason: "parse" }
    : { ok: false, reason: "duplicate-key", field: duplicate };
};

/**
 * The contract shape read both verify runtimes share (AC-16): when the pm-notes
 * declares no variant, the required phase set derives from the shape of the one
 * stored contract, read through the same store and parser the CLI composes. A
 * change with no readable contract leaves the delivered `full` fallback.
 */
const contractShapeRead = (cwd: string): ((changeRef: string) => WorkflowShape | undefined) => {
  const store = createContractFileStore({ changesDirectory: `${cwd}/doc/changes` });
  return (changeRef) => {
    const located = store.resolve(changeRef);
    if (!located.ok) return undefined;
    const text = store.read(located.file);
    if (text === undefined) return undefined;
    const parsed = parseContractDocument(text, { parse: contractYamlParse });
    return parsed.ok ? deriveWorkflowShape(parsed.document) : undefined;
  };
};

const buildVerifyRuntime = (
  store: ReturnType<typeof createStateStore>,
  cwd: string,
): VerifyArtifactToolRuntime => ({
  readPmNotes: (changeRef) => pmNotesRead(cwd, changeRef),
  readRegistry: (changeRef) => registryRead(store, changeRef),
  readShape: contractShapeRead(cwd),
});

/**
 * The shipped `gate-report` composition's one bounded document read (GH-300
 * DM-9, DEC-20). The first call resolves the single committed-slot document and
 * every later call in the same composition reuses it; the map node is resolved
 * by the map's own resolver and no other configuration layer is read.
 */
const buildSuiteMapRead = (
  facts: ServeStateFacts,
): (() => ReturnType<typeof suiteMapReadOfDocument>) => {
  let memo: ReturnType<typeof readCommittedConfigDocument> | undefined;
  const root = readRepositoryFacts({ cwd: facts.cwd, io: nodeRepositoryIo() }).root;
  const selectedConfig = facts.environment[`${facts.brand.environmentPrefix}CONFIG`];
  return () => {
    if (memo === undefined) {
      memo = readCommittedConfigDocument({
        platform: runtimePlatform(),
        homeDirectory: facts.homeDirectory,
        environment: facts.environment,
        ...(root === undefined ? {} : { gitRoot: root }),
        ...(selectedConfig === undefined ? {} : { selectedConfig }),
        enableSystemConfig: false,
        enableUserConfig: false,
        enableProjectLocalConfig: false,
        configurationDirectoryName: facts.brand.configDirectoryName,
        fs: nodeFileSystemFacts(),
      });
    }
    return suiteMapReadOfDocument(memo);
  };
};

const buildGateRuntime = (
  store: ReturnType<typeof createStateStore>,
  facts: ServeStateFacts,
): GateReportToolRuntime => {
  // The serve composition declares no credential source (supervise-only, no
  // credential consumer), so the placeholders refuse with the closed
  // `source-not-supported` reason carried as projection data — the renderer
  // never guesses (DEC-14).
  const credentialUnavailable = {
    ok: false,
    reason: "credential-unavailable",
    failureCode: "config.credential.missing",
    credential: { reason: "source-not-supported" },
  } as const;
  return {
    readSuiteMap: buildSuiteMapRead(facts),
    readShape: contractShapeRead(facts.cwd),
    readLifecycle: (changeRef) => ({
      document: pmNotesRead(facts.cwd, changeRef),
      registry: registryRead(store, changeRef),
    }),
    readRepository: () => {
      const repositoryFacts = readRepositoryFacts({ cwd: facts.cwd, io: nodeRepositoryIo() });
      const parsed = parseGitHubRemote(repositoryFacts.originUrl);
      return {
        binding: parsed.ok
          ? "resolved"
          : parsed.reason === "remote-unsupported"
            ? "remote-unsupported"
            : "address-unresolved",
        head: repositoryFacts.head,
      };
    },
    readWorkflow: () => {
      const read = readCiWorkflowJobNames({
        baseDirectory: facts.cwd,
        fs: nodeFileSystemFacts(),
      });
      return { outcome: read.outcome, names: read.names };
    },
    readOpenPullRequests: async () => credentialUnavailable,
    readDeliveryRequestDetail: async () => credentialUnavailable,
    readCheckRuns: async () => credentialUnavailable,
    readWorkItem: async () => credentialUnavailable,
  };
};

/** The injected facts the serve state composition resolves from. */
export type ServeStateFacts = {
  readonly brand: BrandIdentity;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly cwd: string;
  readonly homeDirectory: string;
  /** The injected synchronous service transport; production builds the socket bridge. */
  readonly serviceClientTransport?: () => StateServiceClientTransportPort;
};

/** The composed state seam: the store at the project root, the hold at the host root. */
export type ServeState =
  | {
      readonly ok: true;
      readonly store: StateStorePort;
      readonly roots: StateScopeRoots;
      readonly readOwnerHold: () => OwnerHoldFact;
      /** The one fallback warning line, when the file path was chosen. */
      readonly warning?: string;
    }
  | { readonly ok: false; readonly code: string };

/**
 * The read/index driver the MCP composition selects (GH-486 PH-02): the
 * size-fresh SQLite index when the runtime provides a binding, the verified scan
 * otherwise. Both answer the same port; only the read cost differs.
 */
const productionStateOptions = (edge: ReturnType<typeof createNodeStateEdge>) =>
  edge.indexAvailable()
    ? ({ driver: "sqlite", edge } as const)
    : ({ driver: "jsonl", edge } as const);

/**
 * Compose the MCP store and its owner-hold read over the one policy (GH-288 F-6).
 *
 * This is the seam the parity suite drives in process: the same checkout, the
 * same environment, and the same policy call the CLI composition makes, so the
 * two surfaces cannot disagree about where a repository's state lives.
 */
export const composeServeState = (facts: ServeStateFacts): ServeState => {
  const scope = resolveCloneScope({
    environment: facts.environment,
    environmentPrefix: facts.brand.environmentPrefix,
    stateDirectoryName: facts.brand.stateDirectoryName,
    homeDirectory: facts.homeDirectory,
    checkout: readCheckoutIdentity({ cwd: facts.cwd, io: nodeRepositoryIo() }),
    ports: {
      readMarker: (commonDir) => readProjectIdentityMarker(commonDir),
      writeMarker: (commonDir, text) => ensureProjectIdentityMarkerText(commonDir, text),
      newProjectIdentifier: () => globalThis.crypto.randomUUID().replace(/-/gu, ""),
    },
  });
  if (!scope.ok) return { ok: false, code: scope.error.code };
  const roots = stateScopeRoots(scope.value);
  // GH-489 API-6: the MCP composition makes the same service/fallback decision
  // as the CLI. A live reachable service routes every read and write through the
  // service; no live service uses the file path with one warning; a live lock
  // whose socket is unreachable refuses `state.service.unavailable`.
  const storeIdentity = {
    level: "local" as const,
    workspaceId: "default",
    fenceNamespace: "mcp",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory: roots.projectRoot,
  };
  const serviceLockPath = `${roots.hostRoot}/${STATE_SERVICE_LOCK_NAME}`;
  const serviceSocketPath = `${roots.hostRoot}/${STATE_SERVICE_SOCKET_NAME}`;
  const serviceEdge = createNodeServiceEdge();
  const availability = stateServiceAvailability(serviceEdge, serviceLockPath);
  const lockRecord = availability.record;
  const serviceLockLive = availability.live && lockRecord !== undefined;
  const identified = availability.identified === true;
  const ownScope = daemonScopeDigest(roots.projectRoot);
  const servedRootOf = (record: NonNullable<typeof lockRecord>): "own" | "foreign" | "unknown" =>
    record.scope === undefined ? "unknown" : record.scope === ownScope ? "own" : "foreign";
  const servedRootPhrase = (root: "own" | "foreign" | "unknown"): string =>
    root === "own"
      ? "this root"
      : root === "foreign"
        ? "another project root"
        : "an unidentified project root";
  const lockServedRoot = lockRecord === undefined ? undefined : servedRootOf(lockRecord);
  const unidentified = serviceLockLive && !identified;
  const unidentifiedDetail =
    lockRecord === undefined
      ? undefined
      : `the state service (pid ${lockRecord.pid}, build ${lockRecord.buildId}) holds a live ` +
        `lock for ${servedRootPhrase(servedRootOf(lockRecord))}; its process identity cannot ` +
        "be verified; confirm the holder with the host's process tools, stop it by its pid, " +
        `or remove ${serviceLockPath} once it is gone`;
  const identifiedDetail =
    lockRecord === undefined
      ? undefined
      : `the state service (pid ${lockRecord.pid}, build ${lockRecord.buildId}) holds a live ` +
        `lock for ${servedRootPhrase(servedRootOf(lockRecord))}; it did not answer on its ` +
        "socket; run state service stop then retry";
  const serviceClientIdentity = {
    pid: process.pid,
    processStartMs: Math.max(0, Date.now() - Math.floor(process.uptime() * 1000)),
    buildId: SERVER_VERSION,
  };
  const serviceTransport =
    serviceLockLive && identified && lockServedRoot !== "foreign"
      ? (() => {
          try {
            return (
              facts.serviceClientTransport?.() ??
              createNodeServiceClientTransport({
                root: roots.hostRoot,
                socketPath: serviceSocketPath,
                environment: facts.environment,
              })
            );
          } catch {
            return undefined;
          }
        })()
      : undefined;
  const probe =
    serviceTransport === undefined
      ? undefined
      : createStateServiceClient({
          identity: storeIdentity,
          transport: serviceTransport,
          client: serviceClientIdentity,
        }).probe();
  const servedRoot: "own" | "foreign" | "unknown" | undefined = unidentified
    ? "unknown"
    : probe !== undefined
      ? probe.root === roots.projectRoot
        ? "own"
        : "foreign"
      : lockServedRoot;
  const decision = decideStateServiceComposition({
    noService: false,
    lockLive: serviceLockLive,
    reachable: probe !== undefined && probe.root === roots.projectRoot,
    ...(servedRoot === undefined ? {} : { servedRoot }),
  });
  const unavailableDetail =
    decision.kind !== "unavailable"
      ? undefined
      : unidentified
        ? unidentifiedDetail
        : identifiedDetail;
  const store: StateStorePort =
    decision.kind === "service" && serviceTransport !== undefined
      ? createStateServiceClient({
          identity: storeIdentity,
          transport: serviceTransport,
          client: serviceClientIdentity,
        })
      : decision.kind === "unavailable"
        ? createUnavailableStateStore(storeIdentity, unavailableDetail)
        : createStateStore(storeIdentity, productionStateOptions(createNodeStateEdge()));
  const warning = decision.kind === "file" ? decision.warning : undefined;
  const readOwnerHold = (): OwnerHoldFact => {
    const marker = readOwnerHoldMarker(
      { storeDirectory: roots.hostRoot },
      nodeOwnerHoldMarkerFileSystem(),
    );
    return resolveOwnerHoldFact({
      environment: facts.environment,
      environmentPrefix: facts.brand.environmentPrefix,
      storeDirectory: roots.hostRoot,
      marker,
    });
  };
  return {
    ok: true,
    store,
    roots,
    readOwnerHold,
    ...(warning === undefined ? {} : { warning }),
  };
};

/** The composed serve surface: the state seam plus the callable toolset. */
export type ServeSurface =
  | { readonly ok: true; readonly toolset: Toolset; readonly state: ServeState & { ok: true } }
  | { readonly ok: false; readonly code: string };

/**
 * Compose the MCP toolset over the same policy-resolved state (GH-288 F-6).
 *
 * The parity suite drives this in process, so the MCP surface's store root and
 * its status payload are compared with the CLI's for the same checkout.
 */
export const composeServeSurface = (facts: ServeStateFacts): ServeSurface => {
  const state = composeServeState(facts);
  if (!state.ok) return { ok: false, code: state.code };
  const toolset = createToolset({
    brand: facts.brand,
    status: buildStatusRuntime(facts.cwd, state.store, state.readOwnerHold),
    verify: buildVerifyRuntime(state.store, facts.cwd),
    gates: buildGateRuntime(state.store, facts),
  });
  return { ok: true, toolset, state };
};

const run = async (): Promise<void> => {
  const environment: Readonly<Record<string, string | undefined>> = { ...process.env };
  const cwd = process.cwd();
  const homeDirectory = environment.HOME ?? environment.USERPROFILE ?? "";
  if (homeDirectory.length === 0) {
    runLifecycle(configurationOutcome("HOME is not set"), diagnostics);
  }

  const brandResult = resolveServeBrand(environment);
  const brand: BrandIdentity = (() => {
    if (brandResult.ok) return brandResult.brand;
    return runLifecycle(brandResult.outcome, diagnostics);
  })();

  const selectedConfig = environment[`${brand.environmentPrefix}CONFIG`];
  const repositoryFacts = readRepositoryFacts({ cwd, io: nodeRepositoryIo() });
  const acquired = acquireFileConfig({
    platform: runtimePlatform(),
    homeDirectory,
    environment,
    ...(repositoryFacts.root === undefined ? {} : { gitRoot: repositoryFacts.root }),
    ...(selectedConfig === undefined ? {} : { selectedConfig }),
    enableSystemConfig: false,
    enableUserConfig: true,
    enableProjectLocalConfig: true,
    configurationDirectoryName: brand.configDirectoryName,
    fs: nodeFileSystemFacts(),
  });
  if (!acquired.ok) {
    runLifecycle(configurationOutcome(acquired.error.code), diagnostics);
  }

  const surface = (() => {
    const composed = composeServeSurface({ brand, environment, cwd, homeDirectory });
    if (composed.ok) return composed;
    return runLifecycle(configurationOutcome(composed.code), diagnostics);
  })();
  const { toolset } = surface;
  if (surface.state.warning !== undefined) diagnostics.write(`${surface.state.warning}\n`);

  const lines = createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY });
  try {
    const outcome = await runProtocol(
      {
        lines,
        writeFrame: (frame) => {
          process.stdout.write(`${frame}\n`);
        },
      },
      { brand, toolset, serverName: brand.binaryName, serverVersion: SERVER_VERSION },
    );
    runLifecycle(outcome, diagnostics);
  } finally {
    lines.close();
  }
};

/**
 * Whether this module is the process entry. Importing the composition seam for
 * in-process parity must never start the stdio loop, so the declared `serve`
 * promise resolves without side effects when the module is merely imported.
 */
const isProcessEntry = (): boolean => {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
};

/** The declared process entry: starts the protocol loop when executed directly. */
export const serve: Promise<void> = isProcessEntry() ? run() : Promise.resolve();
