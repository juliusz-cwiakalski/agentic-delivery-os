/**
 * GH-542 acceptance — AC-07 (PROOF-08, TC-07): command-level security and data
 * acceptance for the daemon-owned resident state service lifecycle, the
 * marker-consistency migration verdict with an extent-named verified relative
 * backup, and install status / production doctor visibility.
 *
 * Security half: readiness requires a live service lock whose pid is alive and
 * whose buildId matches the daemon build plus a socket status answer (and a
 * migrated verdict after a not-migrated pre-spawn store); a same-build live
 * lock that never answers fails closed naming `state service stop` then retry
 * without signalling or replacing it; drain and immediate daemon stops stop the
 * service cleanly without signalling a lane; a corrupt or foreign backup file
 * is refused untouched under the delivered non-retryable `state.schema.mismatch`
 * identity naming the file, expected byte count, sourceDigest and the
 * move-aside remedy; the backup marker stores a relative backupPath; and no
 * secret, credential or absolute host path leaks through the marker or the
 * doctor state check.
 *
 * Data half: first start migrates once with an extent-named atomic verified
 * relative backup before first serve; an append between starts stays migrated
 * with no backup or marker rewrite and `ensure` reports already-current; a
 * pre-GH-542 marker reads migrated with no backup written; post-split,
 * interrupted-then-appended and restored-beneath-marker collision states each
 * take their own extent-named backup while earlier backups stay orphaned;
 * identical backup bytes are reused without a write; `install status` and the
 * production-mounted `doctor` report service running and shard migrated, name
 * the start or migrate fix when down, and remain read-only.
 *
 * Authored before any coder phase (PH-01); every case is expected red on the
 * base tree and passes after PH-02 through PH-04.
 */

import { describe, expect, setDefaultTimeout, test } from "bun:test";
import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { createNodeProcessPort } from "../../packages/adapters/src/daemon/process";
import { createHostSpawnStarter } from "../../packages/adapters/src/host/index";
import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
} from "../../packages/adapters/src/service/index";
import { buildTokenOf, injectedBuildIdentity } from "../../packages/cli/src/build-identity";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import {
  composeProductionStateStore,
  createProductionComposer,
} from "../../packages/cli/src/production";
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";
import {
  appendCommandReceipt,
  appendDaemonLane,
  claimQueueLease,
  declareQueueEntry,
  queueLaneLeaseRecordKey,
  readDaemonLanes,
  readQueueLeases,
  reconcileDaemon,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  COMMAND_RECEIPT_SCHEMA,
  DAEMON_LANE_PAYLOAD_SCHEMA,
  type DaemonRecoveryPort,
  DOCTOR_EVIDENCE_REASONS,
  type DoctorCheck,
  type EconomicsExhaustionRecord,
  type EconomicsRestartRecord,
  ERROR_TABLE,
  type HarnessSpawnStreamOptions,
  QUEUE_LEASE_RECORD_KIND,
  QUEUE_LEASE_SCHEMA,
  STATE_PROTOCOL_VERSION,
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_MIGRATION_SCHEMA,
  type StateServiceConnectionPort,
  type StateServiceEdgePort,
  type StateServiceFrame,
  type StateServiceLockRecord,
  type StateServiceOperationRequest,
  type StateServiceTransportPort,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { renderSystemdUnit } from "../../packages/core/src/domain/daemon-supervisor";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import {
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  loadVerifiedStateServiceEngine,
  readStateServiceLock,
} from "../../packages/core/src/state/service/index";
import { compileArtifact } from "../../scripts/build-binary";
import {
  createMountHarness,
  mountComposition,
  productionStateRoot,
} from "../fixtures/daemon/mount-harness";
import { createRepository } from "../fixtures/projects/temp-repos";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";

setDefaultTimeout(180_000);

const ROOT = process.cwd();
const BASE_DIR = join(ROOT, "tmp", "tmpdir");
const BIN = join(ROOT, "packages", "cli", "bin", "jaiship.ts");

const resolvedBrand = resolveBrandIdentity({ workingName: "jaiship" });
if (!resolvedBrand.ok) throw new Error("fixture: jaiship brand did not resolve");
const BRAND = resolvedBrand.value;
const STATE_DIR_ENV = `${BRAND.environmentPrefix.replace(/_+$/u, "").toUpperCase()}_STATE_DIR`;
const DAEMON_BUILD_ID = buildTokenOf(injectedBuildIdentity());
const WORKSPACE_ID = "default";
const WORKSPACE_ENCODED = encodeURIComponent(WORKSPACE_ID);
const SECRET_CANARY = "GH542-INJECTED-SECRET_CANARY-8d1f42";
const ABSENT_SERVICE_WARNING =
  "no resident state service is live: using the offline O(1) file path";
const DISABLED_SERVICE_WARNING =
  "state service disabled (--no-service): using the offline file path";
const REPLAY_BOUND_MS = 1_000;
const CLIENT_IDENTITY = {
  pid: 4_242,
  processStartMs: 1,
  buildId: "gh542-acceptance-client",
} as const;

const fileUrl = (relativePath: string): string => pathToFileURL(join(ROOT, relativePath)).href;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const killPid = (pid: number, signal: NodeJS.Signals = "SIGKILL"): void => {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return;
  try {
    process.kill(pid, signal);
  } catch {
    // already gone
  }
};

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as { readonly code?: string }).code === "EPERM";
  }
};

type BinRun = {
  readonly exitCode: number;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: Record<string, unknown>;
};

const parseEnvelope = (stdout: string): Record<string, unknown> | undefined => {
  const trimmed = stdout.trim();
  if (!trimmed.startsWith("{")) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

type Workspace = {
  readonly base: string;
  readonly repo: string;
  readonly home: string;
  readonly hostRoot: string;
  readonly stateRoot: string;
  readonly environment: Record<string, string>;
  readonly trackChild: (child: ChildProcess) => void;
  readonly trackPid: (pid: number) => void;
  readonly dispose: () => void;
};

const makeWorkspace = (label: string, extraEnvironment: Record<string, string> = {}): Workspace => {
  mkdirSync(BASE_DIR, { recursive: true });
  const base = mkdtempSync(join(BASE_DIR, `gh542-${label}-`));
  const repo = createRepository(base, "repo");
  const home = join(base, "home");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  const hostRoot = join(base, "host");
  mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
  chmodSync(hostRoot, 0o700);
  const environment: Record<string, string> = {
    HOME: home,
    PATH: `${dirname(process.execPath)}:${process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin"}`,
    [STATE_DIR_ENV]: hostRoot,
    ...extraEnvironment,
  };
  const stateRoot = productionStateRoot({
    environment,
    cwd: repo,
    homeDirectory: home,
    brand: BRAND,
  });
  const children: ChildProcess[] = [];
  const pids: number[] = [];
  const trackChild = (child: ChildProcess): void => {
    children.push(child);
  };
  const trackPid = (pid: number): void => {
    if (Number.isInteger(pid) && pid > 0) pids.push(pid);
  };
  const dispose = (): void => {
    const lock = readLockFile(hostRoot);
    if (lock !== undefined) killPid(lock.pid);
    const daemonPid = readDaemonLockPid(stateRoot);
    if (daemonPid !== undefined) killPid(daemonPid);
    for (const pid of pids) killPid(pid);
    for (const child of children) {
      if (child.pid !== undefined) killPid(child.pid);
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
    }
    rmSync(base, { recursive: true, force: true });
  };
  return {
    base,
    repo,
    home,
    hostRoot,
    stateRoot,
    environment,
    trackChild,
    trackPid,
    dispose,
  };
};

const makeSharedHostWorkspace = (
  label: string,
): {
  readonly base: string;
  readonly home: string;
  readonly hostRoot: string;
  readonly wsA: Workspace;
  readonly wsB: Workspace;
  readonly dispose: () => void;
} => {
  mkdirSync(BASE_DIR, { recursive: true });
  const base = mkdtempSync(join(BASE_DIR, `gh542-${label}-`));
  const repoA = createRepository(base, "repo-a");
  const repoB = createRepository(base, "repo-b");
  const home = join(base, "home");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  const hostRoot = join(base, "host");
  mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
  chmodSync(hostRoot, 0o700);
  const environment: Record<string, string> = {
    HOME: home,
    PATH: `${dirname(process.execPath)}:${process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin"}`,
    [STATE_DIR_ENV]: hostRoot,
  };
  const stateRootA = productionStateRoot({
    environment,
    cwd: repoA,
    homeDirectory: home,
    brand: BRAND,
  });
  const stateRootB = productionStateRoot({
    environment,
    cwd: repoB,
    homeDirectory: home,
    brand: BRAND,
  });
  if (stateRootA === stateRootB) throw new Error("fixture: the two project roots must differ");
  const children: ChildProcess[] = [];
  const pids: number[] = [];
  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    const lock = readLockFile(hostRoot);
    if (lock !== undefined) killPid(lock.pid);
    for (const stateRoot of [stateRootA, stateRootB]) {
      const daemonPid = readDaemonLockPid(stateRoot);
      if (daemonPid !== undefined) killPid(daemonPid);
    }
    for (const pid of pids) killPid(pid);
    for (const child of children) {
      if (child.pid !== undefined) killPid(child.pid);
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
    }
    rmSync(base, { recursive: true, force: true });
  };
  const makeWs = (repo: string, stateRoot: string): Workspace => ({
    base,
    repo,
    home,
    hostRoot,
    stateRoot,
    environment,
    trackChild: (child) => {
      children.push(child);
    },
    trackPid: (pid) => {
      if (Number.isInteger(pid) && pid > 0) pids.push(pid);
    },
    dispose,
  });
  return {
    base,
    home,
    hostRoot,
    wsA: makeWs(repoA, stateRootA),
    wsB: makeWs(repoB, stateRootB),
    dispose,
  };
};

const processPort = createNodeProcessPort();

const processStartMsOf = (pid: number): number => {
  const value = processPort.startTimeMs?.(pid);
  if (value === undefined) throw new Error("fixture: process start time is unavailable");
  return value;
};

type LockRecordView = StateServiceLockRecord & { readonly scope?: string };

const writeLockRecord = (
  ws: Workspace,
  record: {
    readonly token: string;
    readonly pid: number;
    readonly processStartMs: number;
    readonly buildId: string;
    readonly scope?: string;
    readonly acquiredAtMs?: number;
  },
): void => {
  const text = `${JSON.stringify({
    token: record.token,
    pid: record.pid,
    processStartMs: record.processStartMs,
    buildId: record.buildId,
    acquiredAtMs: record.acquiredAtMs ?? Date.now(),
    ...(record.scope === undefined ? {} : { scope: record.scope }),
  })}\n`;
  writeFileSync(lockPathOf(ws), text, { mode: 0o600 });
};

const spawnSilentProcess = (
  ws: Workspace,
  options: { readonly ignoreTerm?: boolean } = {},
): ChildProcess => {
  const source =
    options.ignoreTerm === true
      ? 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'
      : "setInterval(() => {}, 1000);";
  const child = spawn(process.execPath, ["-e", source], {
    cwd: ws.repo,
    env: ws.environment,
    stdio: "ignore",
  });
  ws.trackChild(child);
  if (child.pid === undefined) throw new Error("fixture: silent process spawn failed");
  ws.trackPid(child.pid);
  return child;
};

const renamedRuntimePath = (ws: Workspace): string => {
  const runtimeDir = join(ws.base, "runtime");
  mkdirSync(runtimeDir, { recursive: true, mode: 0o755 });
  const target = join(runtimeDir, "jaiship-runtime");
  try {
    linkSync(process.execPath, target);
  } catch {
    copyFileSync(process.execPath, target);
    chmodSync(target, 0o755);
  }
  return target;
};

const writeEntryWrapper = (ws: Workspace, runtimePath: string, label: string): string => {
  const source = `#!${runtimePath}
const args = process.argv.slice(2);
const self = process.argv[1];
const { runBinLauncher } = await import(${JSON.stringify(fileUrl("packages/cli/src/bin-launcher.ts"))});
const { injectedBuildIdentity } = await import(${JSON.stringify(fileUrl("packages/cli/src/build-identity.ts"))});
const code = await runBinLauncher({
  declaredWorkingName: "jaiship",
  priorWorkingName: "delivery-os",
  argv: args,
  environment: process.env,
  cwd: process.cwd(),
  streams: { stdout: process.stdout, stderr: process.stderr },
  processId: process.pid,
  signalHost: process,
  daemonEntry: self,
  buildIdentity: injectedBuildIdentity(),
  runningArtifactPath: self,
  ownsInstallation: true,
});
if (code !== 0) process.exitCode = code;
`;
  const path = join(ws.base, `${label}.ts`);
  writeFileSync(path, source, { mode: 0o755 });
  chmodSync(path, 0o755);
  return path;
};

const writeDaemonConfig = (
  ws: Workspace,
  values: { readonly heartbeatIntervalMs?: number; readonly lockStalenessMs?: number },
): void => {
  const directory = join(ws.repo, ".jaiship");
  mkdirSync(directory, { recursive: true });
  const lines = ["daemon:"];
  if (values.heartbeatIntervalMs !== undefined) {
    lines.push(`  heartbeat-interval: ${values.heartbeatIntervalMs}`);
  }
  if (values.lockStalenessMs !== undefined) {
    lines.push(`  lock-staleness: ${values.lockStalenessMs}`);
  }
  writeFileSync(join(directory, "config.yaml"), `${lines.join("\n")}\n`);
};

const queueEntryPayloadAt = (
  ref: string,
  priority: number,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  schema: "delivery.queue.entry.v1",
  ref,
  repository: "github.com/acme/widgets",
  repositoryRoot: "/tmp/acme-repo",
  priority,
  recordedAt: "2026-12-15T10:00:00Z",
  ...extra,
});

const latestHeartbeatOrdinal = (ws: Workspace): number => {
  let latest = 0;
  for (const record of ledgerRecordsOf(ws)) {
    if (record.kind !== "daemon.heartbeat" || !isObject(record.payload)) continue;
    const ordinal = Number(record.payload.ordinal);
    if (Number.isInteger(ordinal) && ordinal > latest) latest = ordinal;
  }
  return latest;
};

const socketRecords = (ws: Workspace): readonly Record<string, unknown>[] => {
  const statusReply = queryService(ws, { operation: "status" });
  const seq = isObject(statusReply?.body) ? Number(statusReply?.body?.seq ?? 0) : 0;
  const readReply = queryService(ws, {
    operation: "readRecords",
    readRecords: { atSeq: seq },
  });
  const body = isObject(readReply?.body) ? readReply.body : undefined;
  const records = body?.records;
  return Array.isArray(records)
    ? records.filter((record): record is Record<string, unknown> => isObject(record))
    : [];
};

const composeInProcess = (ws: Workspace): ReturnType<typeof composeProductionStateStore> => {
  const identity: StateStoreIdentity = {
    level: "local",
    workspaceId: WORKSPACE_ID,
    fenceNamespace: "cli",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory: ws.stateRoot,
  };
  return composeProductionStateStore({
    identity,
    hostRoot: ws.hostRoot,
    noService: false,
    processId: process.pid,
    processStartMs: processStartMsOf(process.pid),
    buildId: DAEMON_BUILD_ID,
    environment: ws.environment,
    daemonEntry: BIN,
    offline: () => refusingStore(identity),
  });
};

const writeOrderRecordingWrapper = (
  ws: Workspace,
  runtimePath: string,
  label: string,
): { readonly path: string; readonly logPath: string } => {
  const logPath = join(ws.base, `${label}-order.json`);
  const source = `#!${runtimePath}
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const self = process.argv[1];
const serviceStart = args.some((arg, index) => arg === "state" && args[index + 1] === "service" && args[index + 2] === "start");
if (serviceStart) {
  const ledger = ${JSON.stringify(ledgerPathOf(ws))};
  const ledgerText = existsSync(ledger) ? readFileSync(ledger, "utf8") : "";
  writeFileSync(${JSON.stringify(logPath)}, JSON.stringify({
    daemonLockExists: existsSync(${JSON.stringify(daemonLockPathOf(ws))}),
    ledgerBytes: Buffer.byteLength(ledgerText),
    ledgerHasDaemonInstance: ledgerText.includes("daemon.instance"),
  }));
}
const { runBinLauncher } = await import(${JSON.stringify(fileUrl("packages/cli/src/bin-launcher.ts"))});
const { injectedBuildIdentity } = await import(${JSON.stringify(fileUrl("packages/cli/src/build-identity.ts"))});
const code = await runBinLauncher({
  declaredWorkingName: "jaiship",
  priorWorkingName: "delivery-os",
  argv: args,
  environment: process.env,
  cwd: process.cwd(),
  streams: { stdout: process.stdout, stderr: process.stderr },
  processId: process.pid,
  signalHost: process,
  daemonEntry: self,
  buildIdentity: injectedBuildIdentity(),
  runningArtifactPath: self,
  ownsInstallation: true,
});
if (code !== 0) process.exitCode = code;
`;
  const path = join(ws.base, `${label}.ts`);
  writeFileSync(path, source, { mode: 0o755 });
  chmodSync(path, 0o755);
  return { path, logPath };
};

const refusingStore = (identity: StateStoreIdentity): StateStorePort => {
  const refuse = () => ({
    ok: false as const,
    error: {
      kind: "state" as const,
      code: "state.store.unknown" as const,
      consequence: "not_landed" as const,
      location: { path: identity.stateDirectory },
    },
  });
  return {
    identity,
    read: refuse,
    readRecords: refuse,
    append: refuse,
    appendBatch: refuse,
    replaceDocument: refuse,
    acquireFence: refuse,
    releaseFence: refuse,
    fenceStatus: () => ({ held: false, stale: false }),
    recoverFence: refuse,
    checkIntegrity: refuse,
    repairTornTail: refuse,
    salvage: refuse,
    readStoreArtifact: refuse,
    ensureStoreArtifact: refuse,
  };
};

const composeDecisionFor = (
  ws: Workspace,
  options: {
    readonly noService?: boolean;
    readonly exchangeCount: { value: number };
    readonly offlineCalled: { value: boolean };
    readonly identity?: StateStoreIdentity;
    readonly hostRoot?: string;
  },
): ReturnType<typeof composeProductionStateStore> => {
  const identity: StateStoreIdentity = options.identity ?? {
    level: "local",
    workspaceId: WORKSPACE_ID,
    fenceNamespace: "cli",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory: ws.stateRoot,
  };
  return composeProductionStateStore({
    identity,
    hostRoot: options.hostRoot ?? ws.hostRoot,
    noService: options.noService === true,
    processId: 4_242,
    processStartMs: 1,
    buildId: DAEMON_BUILD_ID,
    environment: ws.environment,
    serviceClientTransport: () => ({
      exchange: () => {
        options.exchangeCount.value += 1;
        return [];
      },
    }),
    offline: () => {
      options.offlineCalled.value = true;
      return refusingStore(identity);
    },
  });
};

const buildCountingRuntime = (
  ws: Workspace,
  options: {
    readonly edgeTransform?: (edge: StateServiceEdgePort) => StateServiceEdgePort;
  } = {},
) => {
  const base = createNodeServiceEdge();
  const ledger = ledgerPathOf(ws);
  const marker = readMarker(ws);
  const backupPath =
    marker !== undefined && typeof marker.backupPath === "string"
      ? join(ws.stateRoot, marker.backupPath)
      : undefined;
  const markerByteCount =
    marker !== undefined && typeof marker.byteCount === "number" ? marker.byteCount : 0;
  const counts = {
    ledgerReadTexts: 0,
    backupReadTexts: 0,
    ledgerReadFroms: 0,
    backupReadFroms: 0,
    readFromCalls: 0,
    extentReads: 0,
    readFromOffsets: [] as number[],
    readTextPaths: [] as string[],
  };
  let release: (() => void) | undefined;
  const stopped = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markListening: (() => void) | undefined;
  const listening = new Promise<void>((resolve) => {
    markListening = resolve;
  });
  const countedBase: StateServiceEdgePort = {
    ...base,
    readText: (path) => {
      counts.readTextPaths.push(path);
      if (path === ledger) counts.ledgerReadTexts += 1;
      if (backupPath !== undefined && path === backupPath) counts.backupReadTexts += 1;
      return base.readText(path);
    },
    readFrom: (path, offset) => {
      counts.readFromCalls += 1;
      if (backupPath !== undefined && path === backupPath) counts.backupReadFroms += 1;
      if (path === ledger) {
        counts.ledgerReadFroms += 1;
        counts.readFromOffsets.push(offset);
        if (offset < markerByteCount) counts.extentReads += 1;
      }
      return base.readFrom(path, offset);
    },
    waitForStopSignal: () => stopped,
  };
  const counted: StateServiceEdgePort = options.edgeTransform
    ? options.edgeTransform(countedBase)
    : countedBase;
  let handler: ((connection: StateServiceConnectionPort) => void) | undefined;
  const transport: StateServiceTransportPort = {
    listen: async (onConnection) => {
      handler = onConnection;
      markListening?.();
    },
    connect: async () => {
      throw new Error("the composed test speaks through the captured handler");
    },
    close: async () => undefined,
  };
  const identity: StateStoreIdentity = {
    level: "local",
    workspaceId: WORKSPACE_ID,
    fenceNamespace: "cli",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory: ws.stateRoot,
  };
  const composition: StateServiceComposition = {
    buildId: DAEMON_BUILD_ID,
    primaryRoot: ws.stateRoot,
    workspaceId: WORKSPACE_ID,
    hostRoot: ws.hostRoot,
    socketPath: socketPathOf(ws),
    lockPath: lockPathOf(ws),
    snapshotPath: snapshotPathOf(ws),
    ledgerPath: ledgerPathOf(ws),
    migrationPath: markerPathOf(ws),
    telemetryPath: join(ws.stateRoot, `service-telemetry.${WORKSPACE_ENCODED}.jsonl`),
    auditPath: join(ws.stateRoot, `service-audit.${WORKSPACE_ENCODED}.jsonl`),
    edge: counted,
    transport,
    store: refusingStore(identity),
    unit: "jaiship-state.service",
    newToken: () => globalThis.crypto.randomUUID(),
  };
  const runtime = createStateServiceRuntime(composition);
  return {
    runtime,
    listening,
    release: () => release?.(),
    connectionHandler: () => handler,
    counts,
    snapshotCounts: () => ({
      ledgerReadTexts: counts.ledgerReadTexts,
      backupReadTexts: counts.backupReadTexts,
      ledgerReadFroms: counts.ledgerReadFroms,
      backupReadFroms: counts.backupReadFroms,
      readFromCalls: counts.readFromCalls,
      extentReads: counts.extentReads,
      readFromOffsets: [...counts.readFromOffsets],
      readTextPaths: [...counts.readTextPaths],
    }),
  };
};

type RuntimeStartResult = Awaited<
  ReturnType<ReturnType<typeof createStateServiceRuntime>["start"]>
>;

const startRuntimeToListening = async (
  harness: ReturnType<typeof buildCountingRuntime>,
): Promise<{
  readonly elapsedMs: number;
  readonly result: RuntimeStartResult;
  readonly counts: ReturnType<ReturnType<typeof buildCountingRuntime>["snapshotCounts"]>;
}> => {
  const startedAt = performance.now();
  const startPromise = harness.runtime.start({ foreground: true });
  let outcome:
    | { readonly kind: "listening" }
    | { readonly kind: "resolved"; readonly result: RuntimeStartResult };
  try {
    outcome = await Promise.race([
      harness.listening.then(() => ({ kind: "listening" as const })),
      startPromise.then((result) => ({ kind: "resolved" as const, result })),
      sleep(15_000).then(() => {
        throw new Error("timed out waiting for the composed runtime to listen");
      }),
    ]);
  } catch (error) {
    harness.release();
    await startPromise.catch(() => undefined);
    throw error;
  }
  const elapsedMs = performance.now() - startedAt;
  if (outcome.kind === "resolved") {
    const detail = JSON.stringify(outcome.result);
    harness.release();
    await startPromise.catch(() => undefined);
    throw new Error(`the composed runtime resolved before listening: ${detail}`);
  }
  const counts = harness.snapshotCounts();
  harness.release();
  const result = await startPromise;
  return { elapsedMs, result, counts };
};

const runCommandProcess = (
  ws: Workspace,
  command: string,
  args: readonly string[],
  options: {
    readonly timeoutMs?: number;
    readonly environment?: Record<string, string>;
  } = {},
): Promise<BinRun> =>
  new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      cwd: ws.repo,
      env: { ...ws.environment, ...(options.environment ?? {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    ws.trackChild(child);
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (child.pid !== undefined) killPid(child.pid);
      reject(
        new Error(
          `timed out running ${command} ${args.join(" ")}\nstdout: ${stdout}\nstderr: ${stderr}`,
        ),
      );
    }, options.timeoutMs ?? 25_000);
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode: code ?? 1,
        signal,
        stdout,
        stderr,
        ...(parseEnvelope(stdout) === undefined ? {} : { envelope: parseEnvelope(stdout) }),
      });
    });
  });

const runEntryProcess = (
  ws: Workspace,
  entry: string,
  argv: readonly string[],
  options: {
    readonly timeoutMs?: number;
    readonly environment?: Record<string, string>;
    readonly runtime?: string;
  } = {},
): Promise<BinRun> =>
  runCommandProcess(ws, options.runtime ?? process.execPath, [entry, ...argv], options);

const runExecutable = (
  ws: Workspace,
  executable: string,
  argv: readonly string[],
  options: {
    readonly timeoutMs?: number;
    readonly environment?: Record<string, string>;
  } = {},
): Promise<BinRun> => runCommandProcess(ws, executable, argv, options);

const runBin = (
  ws: Workspace,
  argv: readonly string[],
  options: { readonly timeoutMs?: number; readonly environment?: Record<string, string> } = {},
): Promise<BinRun> => runEntryProcess(ws, BIN, argv, options);

const runExecutableJson = async (
  ws: Workspace,
  executable: string,
  argv: readonly string[],
  options: { readonly timeoutMs?: number; readonly environment?: Record<string, string> } = {},
): Promise<{ readonly run: BinRun; readonly envelope: Record<string, unknown> }> => {
  const run = await runExecutable(ws, executable, ["--json", ...argv], options);
  if (run.envelope === undefined) {
    throw new Error(
      `no JSON envelope for ${argv.join(" ")} (exit ${String(run.exitCode)})\n${run.stdout}\n${run.stderr}`,
    );
  }
  return { run, envelope: run.envelope };
};

const runJson = async (
  ws: Workspace,
  argv: readonly string[],
  options: { readonly timeoutMs?: number; readonly environment?: Record<string, string> } = {},
): Promise<{ readonly run: BinRun; readonly envelope: Record<string, unknown> }> => {
  const run = await runBin(ws, ["--json", ...argv], options);
  if (run.envelope === undefined) {
    throw new Error(
      `no JSON envelope for ${argv.join(" ")} (exit ${String(run.exitCode)})\n${run.stdout}\n${run.stderr}`,
    );
  }
  return { run, envelope: run.envelope };
};

const dataOf = (envelope: Record<string, unknown>): Record<string, unknown> => {
  const data = envelope.data;
  return isObject(data) ? data : {};
};

const errorOf = (envelope: Record<string, unknown>): Record<string, unknown> => {
  const error = envelope.error;
  return isObject(error) ? error : {};
};

const queueEntryRecord = (ordinal: number) => {
  const ref = `GH-${String(900 + ordinal)}`;
  return buildRecord("queue.entry", `queue.entries:${ref}`, ordinal, {
    schema: "delivery.queue.entry.v1",
    ref,
    repository: "github.com/acme/widgets",
    repositoryRoot: "/tmp/acme-repo",
    priority: ordinal,
    recordedAt: "2026-12-15T10:00:00Z",
  });
};

const queueEntryRecordAt = (sequence: number, tag: number) => {
  const ref = `GH-${String(1000 + tag)}`;
  return buildRecord("queue.entry", `queue.entries:${ref}`, sequence, {
    schema: "delivery.queue.entry.v1",
    ref,
    repository: "github.com/acme/widgets",
    repositoryRoot: "/tmp/acme-repo",
    priority: tag,
    recordedAt: "2026-12-15T10:00:00Z",
  });
};

const laneRecordPayload = (ref: string) => ({
  schema: DAEMON_LANE_PAYLOAD_SCHEMA,
  ref,
  state: "delivering" as const,
  spawnOrdinal: 1,
  sessionId: "session-gh542",
  harnessKind: "opencode",
  recordedAt: "2026-12-15T10:00:00Z",
});

const headerPathOf = (ws: Workspace): string =>
  join(ws.stateRoot, `header.${WORKSPACE_ENCODED}.json`);

const ledgerPathOf = (ws: Workspace): string =>
  join(ws.stateRoot, `ledger.${WORKSPACE_ENCODED}.jsonl`);

const markerPathOf = (ws: Workspace): string =>
  join(ws.stateRoot, `migration.${WORKSPACE_ENCODED}.json`);

const snapshotPathOf = (ws: Workspace): string =>
  join(ws.stateRoot, `snapshot.${WORKSPACE_ENCODED}.json`);

const lockPathOf = (ws: Workspace): string => join(ws.hostRoot, "state-service.lock");

const socketPathOf = (ws: Workspace): string => join(ws.hostRoot, "state-service.sock");

const daemonLockPathOf = (ws: Workspace): string => join(ws.stateRoot, "daemon.lock");

const seedLedger = (ws: Workspace, records: readonly ReturnType<typeof buildRecord>[]) => {
  mkdirSync(ws.stateRoot, { recursive: true, mode: 0o700 });
  chmodSync(ws.stateRoot, 0o700);
  const headerPath = headerPathOf(ws);
  if (!existsSync(headerPath)) {
    writeFileSync(headerPath, `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`, {
      mode: 0o600,
    });
  }
  const text = records.map(serializeRecord).join("");
  writeFileSync(ledgerPathOf(ws), text, { mode: 0o600 });
  return { text, records };
};

const appendRecords = (
  ws: Workspace,
  existingText: string,
  records: readonly ReturnType<typeof buildRecord>[],
) => {
  const nextText = `${existingText}${records.map(serializeRecord).join("")}`;
  writeFileSync(ledgerPathOf(ws), nextText, { mode: 0o600 });
  return nextText;
};

const sourceDigestOf = (text: string): string => {
  const loaded = loadVerifiedStateServiceEngine({ text });
  if (!loaded.ok) throw new Error(`fixture ledger did not verify: ${loaded.code} ${loaded.detail}`);
  return loaded.sourceDigest;
};

const backupNameOf = (sourceDigest: string): string =>
  `migration-backup.${WORKSPACE_ENCODED}.${sourceDigest}.jsonl`;

const backupPathOf = (ws: Workspace, sourceDigest: string): string =>
  join(ws.stateRoot, backupNameOf(sourceDigest));

const readDaemonLockPid = (stateRoot: string): number | undefined => {
  const path = join(stateRoot, "daemon.lock");
  if (!existsSync(path)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!isObject(parsed)) return undefined;
    const pid = Number(parsed.pid);
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
};

const readMarker = (ws: Workspace): Record<string, unknown> | undefined => {
  const path = markerPathOf(ws);
  if (!existsSync(path)) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  return isObject(parsed) ? parsed : undefined;
};

const fileMode = (path: string): number => statSync(path).mode & 0o777;

const readLockFile = (hostRoot: string): LockRecordView | undefined => {
  const path = join(hostRoot, "state-service.lock");
  if (!existsSync(path)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!isObject(parsed)) return undefined;
    const pid = Number(parsed.pid);
    const buildId = String(parsed.buildId ?? "");
    const token = String(parsed.token ?? "");
    const processStartMs = Number(parsed.processStartMs ?? 0);
    const acquiredAtMs = Number(parsed.acquiredAtMs ?? 0);
    const scope =
      typeof parsed.scope === "string" && parsed.scope.length > 0 ? parsed.scope : undefined;
    if (!Number.isInteger(pid) || token.length === 0) return undefined;
    return {
      token,
      pid,
      processStartMs,
      buildId,
      acquiredAtMs,
      ...(scope === undefined ? {} : { scope }),
    };
  } catch {
    return undefined;
  }
};

const snapshotTree = (root: string): string => {
  if (!existsSync(root)) return "absent";
  const entries: string[] = [];
  const walk = (directory: string, prefix: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const relative = prefix.length === 0 ? name : `${prefix}/${name}`;
      const stat = statSync(path);
      if (stat.isDirectory()) {
        entries.push(`d:${relative}:${String(stat.mode & 0o777)}`);
        walk(path, relative);
      } else if (stat.isFile()) {
        entries.push(
          `f:${relative}:${String(stat.size)}:${String(stat.mode & 0o777)}:${stat.mtimeMs}:${readFileSync(path).toString("hex")}`,
        );
      } else {
        entries.push(`o:${relative}:${String(stat.mode & 0o777)}`);
      }
    }
  };
  walk(root, "");
  return entries.join("|");
};

const helloFrame = (): Uint8Array => {
  const encoded = encodeStateServiceFrame({
    frame: "hello",
    requestId: 1,
    minVersion: STATE_PROTOCOL_VERSION,
    maxVersion: STATE_PROTOCOL_VERSION,
    client: CLIENT_IDENTITY,
  });
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

const requestFrame = (request: Record<string, unknown>): Uint8Array => {
  const encoded = encodeStateServiceFrame({
    frame: "request",
    requestId: 2,
    ...request,
  } as never);
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

const queryService = (
  ws: Workspace,
  request: Record<string, unknown>,
  timeoutMs = 1_500,
): { readonly operation?: string; readonly body?: Record<string, unknown> } | undefined => {
  const transport = createNodeServiceClientTransport({
    root: ws.hostRoot,
    socketPath: socketPathOf(ws),
    environment: { PATH: ws.environment.PATH ?? "/usr/bin:/bin" },
    timeoutMs,
  });
  const frames = transport.exchange({
    hello: helloFrame(),
    request: requestFrame(request),
  });
  for (const frame of frames) {
    const decoded = decodeStateServiceFrame(frame);
    if (!decoded.ok) continue;
    if (decoded.value.frame !== "response") continue;
    if (decoded.value.requestId !== 2) continue;
    const body = decoded.value.body;
    return {
      operation: decoded.value.operation,
      ...(isObject(body) ? { body } : {}),
    };
  }
  return undefined;
};

const waitUntil = async <T>(
  probe: () => Promise<T | undefined> | T | undefined,
  timeoutMs: number,
  label: string,
): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${label}`);
    await sleep(25);
  }
};

const waitForServiceReady = async (
  ws: Workspace,
  timeoutMs = 3_000,
): Promise<{ readonly lock: StateServiceLockRecord; readonly status: Record<string, unknown> }> => {
  const ready = await waitUntil(
    () => {
      const lock = readStateServiceLock(createNodeServiceEdge(), lockPathOf(ws));
      if (lock === undefined || !isAlive(lock.pid)) return undefined;
      try {
        const response = queryService(ws, { operation: "status" }, 750);
        if (response === undefined || response.operation !== "status") return undefined;
        return { lock, status: response.body ?? {} };
      } catch {
        return undefined;
      }
    },
    timeoutMs,
    "the state service lock and socket status",
  );
  ws.trackPid(ready.lock.pid);
  return ready;
};

const waitForProcessExit = async (exited: Promise<void>, timeoutMs: number): Promise<boolean> => {
  let settled = false;
  const timeout = sleep(timeoutMs).then(() => {
    settled = true;
    return false;
  });
  const result = await Promise.race([
    exited.then(() => {
      settled = true;
      return true;
    }),
    timeout,
  ]);
  return settled && result;
};

type ServiceHandle = {
  readonly child: ChildProcess;
  readonly exited: Promise<void>;
  readonly stop: () => Promise<void>;
};

const startProductionService = async (
  ws: Workspace,
  options: { readonly environment?: Record<string, string>; readonly requireReady?: boolean } = {},
): Promise<ServiceHandle> => {
  const child = spawn(
    process.execPath,
    [BIN, "--json", "state", "service", "start", "--foreground"],
    {
      cwd: ws.repo,
      env: { ...ws.environment, ...(options.environment ?? {}) },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  ws.trackChild(child);
  if (child.pid !== undefined) ws.trackPid(child.pid);
  let stdout = "";
  let stderr = "";
  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr?.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const exited = new Promise<void>((resolve) => {
    child.on("close", () => {
      resolve();
    });
  });
  if (options.requireReady !== false) {
    await waitForServiceReady(ws, 10_000);
  }
  const stop = async (): Promise<void> => {
    if (child.pid !== undefined && isAlive(child.pid)) {
      killPid(child.pid, "SIGTERM");
    }
    const done = await waitForProcessExit(exited, 10_000);
    if (!done && child.pid !== undefined) {
      killPid(child.pid, "SIGKILL");
      await waitForProcessExit(exited, 2_000);
    }
  };
  void stdout;
  void stderr;
  return { child, exited, stop };
};

type TrackedProcess = {
  readonly child: ChildProcess;
  readonly exited: Promise<{ readonly code: number | null; readonly signal: string | null }>;
  readonly stdout: () => string;
  readonly stderr: () => string;
  readonly output: () => string;
};

const spawnTrackedProcess = (
  ws: Workspace,
  command: string,
  args: readonly string[],
  options: { readonly environment?: Record<string, string> } = {},
): TrackedProcess => {
  const child = spawn(command, [...args], {
    cwd: ws.repo,
    env: { ...ws.environment, ...(options.environment ?? {}) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  ws.trackChild(child);
  if (child.pid !== undefined) ws.trackPid(child.pid);
  let stdout = "";
  let stderr = "";
  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr?.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const exited = new Promise<{ readonly code: number | null; readonly signal: string | null }>(
    (resolve) => {
      child.on("close", (code, signal) => {
        resolve({ code, signal });
      });
    },
  );
  return {
    child,
    exited,
    stdout: () => stdout,
    stderr: () => stderr,
    output: () => `${stdout}\n${stderr}`,
  };
};

const startForegroundServiceWithReady = async (
  ws: Workspace,
  options: { readonly timeoutMs?: number } = {},
): Promise<{
  readonly process: TrackedProcess;
  readonly lock: StateServiceLockRecord;
  readonly stop: () => Promise<void>;
}> => {
  const proc = spawnTrackedProcess(ws, process.execPath, [
    BIN,
    "--json",
    "state",
    "service",
    "start",
    "--foreground",
  ]);
  let exitInfo: { readonly code: number | null; readonly signal: string | null } | undefined;
  void proc.exited.then((value) => {
    exitInfo = value;
  });
  const deadline = Date.now() + (options.timeoutMs ?? 15_000);
  for (;;) {
    if (exitInfo !== undefined) {
      throw new Error(`state service start exited ${String(exitInfo.code)}\n${proc.output()}`);
    }
    try {
      const ready = await waitForServiceReady(ws, 250);
      return {
        process: proc,
        lock: ready.lock,
        stop: async () => {
          if (proc.child.pid !== undefined && isAlive(proc.child.pid)) {
            killPid(proc.child.pid, "SIGTERM");
          }
          const done = await waitForProcessExit(
            proc.exited.then(() => undefined),
            8_000,
          );
          if (!done && proc.child.pid !== undefined) {
            killPid(proc.child.pid, "SIGKILL");
            await waitForProcessExit(
              proc.exited.then(() => undefined),
              2_000,
            );
          }
        },
      };
    } catch {
      if (Date.now() >= deadline) {
        throw new Error(`timed out waiting for state service start; output:\n${proc.output()}`);
      }
      await sleep(50);
    }
  }
};

const fnv1a64BigInt = (bytes: Uint8Array): string => {
  let hash = 14695981039346656037n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 1099511628211n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, "0");
};

const rewriteLockBuildId = (ws: Workspace, buildId: string): LockRecordView => {
  const lock = readLockFile(ws.hostRoot);
  if (lock === undefined) throw new Error("fixture: no live state-service lock to rewrite");
  writeFileSync(lockPathOf(ws), JSON.stringify({ ...lock, buildId }), { mode: 0o600 });
  return { ...lock, buildId };
};

const slowWrapperSource = (): string => `#!${process.execPath}
const args = process.argv.slice(2);
const self = process.argv[1];
const { runBinLauncher } = await import(${JSON.stringify(fileUrl("packages/cli/src/bin-launcher.ts"))});
const { injectedBuildIdentity } = await import(${JSON.stringify(fileUrl("packages/cli/src/build-identity.ts"))});
const serviceStart = args.some((arg, index) => arg === "state" && args[index + 1] === "service" && args[index + 2] === "start");
if (serviceStart) {
  await new Promise((resolve) => setTimeout(resolve, 5600));
}
const code = await runBinLauncher({
  declaredWorkingName: "jaiship",
  priorWorkingName: "delivery-os",
  argv: args,
  environment: process.env,
  cwd: process.cwd(),
  streams: { stdout: process.stdout, stderr: process.stderr },
  processId: process.pid,
  signalHost: process,
  daemonEntry: self,
  buildIdentity: injectedBuildIdentity(),
  runningArtifactPath: self,
  ownsInstallation: true,
});
if (code !== 0) process.exitCode = code;
`;

const writeSlowWrapper = (ws: Workspace): string => {
  const path = join(ws.base, "slow-entry.ts");
  writeFileSync(path, slowWrapperSource(), { mode: 0o755 });
  chmodSync(path, 0o755);
  return path;
};

const daemonStart = async (
  ws: Workspace,
  options: { readonly entry?: string; readonly timeoutMs?: number } = {},
): Promise<BinRun> =>
  options.entry === undefined
    ? runBin(ws, ["--json", "daemon", "start"], { timeoutMs: options.timeoutMs ?? 20_000 })
    : runEntryProcess(ws, options.entry, ["--json", "daemon", "start"], {
        timeoutMs: options.timeoutMs ?? 20_000,
      });

const daemonStartPid = (run: BinRun): number | undefined => {
  if (run.envelope === undefined) return undefined;
  const data = dataOf(run.envelope);
  const instance = data.instance;
  if (!isObject(instance)) return undefined;
  const pid = Number(instance.pid);
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
};

const waitForDaemonExit = async (pid: number | undefined): Promise<void> => {
  if (pid === undefined) return;
  await waitUntil(
    () => (isAlive(pid) ? undefined : true),
    15_000,
    "the daemon child process to exit",
  );
};

const ledgerRecordsOf = (ws: Workspace): readonly Record<string, unknown>[] =>
  readFileSync(ledgerPathOf(ws), "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

const latestLaneRecord = (ws: Workspace, ref: string): Record<string, unknown> | undefined => {
  const records = ledgerRecordsOf(ws).filter(
    (record) => record.kind === "daemon.lane" && isObject(record.payload),
  );
  const matching = records.filter(
    (record) => (record.payload as Record<string, unknown>).ref === ref,
  );
  const last = matching.at(-1);
  return isObject(last?.payload) ? (last.payload as Record<string, unknown>) : undefined;
};

const productionProgram = async (ws: Workspace) => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: ws.environment,
    cwd: ws.repo,
    homeDirectory: ws.home,
    workingName: BRAND.binaryName,
    processId: 4_242,
    daemonEntry: BIN,
    ownsInstallation: true,
  });
  return await composer(BRAND);
};

const runProductionDoctor = async (ws: Workspace) => {
  const program = await productionProgram(ws);
  const definition = program.commands.doctor;
  expect(definition, "doctor must be mounted in the production composition").toBeDefined();
  if (definition === undefined) throw new Error("doctor is not mounted");
  const outcome = (await definition.handler({
    command: "doctor",
    flags: {},
    argv: ["doctor"],
    positionals: [],
    brand: BRAND,
  } as never)) as {
    readonly data?: Record<string, unknown>;
    readonly error?: {
      readonly code?: string;
      readonly report?: Record<string, unknown>;
    };
  };
  const report = outcome.data ?? outcome.error?.report;
  if (!isObject(report)) throw new Error("doctor outcome carried no report");
  const checks = report.checks;
  if (!Array.isArray(checks)) throw new Error("doctor report carried no checks");
  const state = checks.find(
    (entry): entry is Record<string, unknown> => isObject(entry) && entry.area === "state",
  );
  if (state === undefined) throw new Error("doctor report carried no state check");
  return { report, state: state as unknown as DoctorCheck & Record<string, unknown> };
};

const expectMarkerBackup = (
  ws: Workspace,
  expectedDigest: string,
  expectedCount: number,
  expectedBytes: number,
) => {
  const marker = readMarker(ws);
  expect(marker, "migration marker is absent").toBeDefined();
  if (marker === undefined) throw new Error("migration marker is absent");
  expect(marker.schema).toBe(STATE_SERVICE_MIGRATION_SCHEMA);
  expect(marker.sourceDigest).toBe(expectedDigest);
  expect(marker.recordCount).toBe(expectedCount);
  expect(marker.byteCount).toBe(expectedBytes);
  const perRoot = marker.perRootCounts;
  expect(isObject(perRoot)).toBe(true);
  if (!isObject(perRoot)) throw new Error("marker perRootCounts is not an object");
  const perRootKeys = Object.keys(perRoot);
  expect(perRootKeys, "perRootCounts must name one workspace identifier").toHaveLength(1);
  const rootKey = perRootKeys[0] ?? "";
  expect(rootKey.length).toBeGreaterThan(0);
  expect(rootKey.startsWith("/")).toBe(false);
  expect(rootKey).not.toContain("/");
  expect(rootKey).not.toContain("\\");
  expect(rootKey).not.toContain(ws.hostRoot);
  expect(rootKey).not.toContain(ws.stateRoot);
  expect(perRoot[rootKey]).toBe(expectedCount);
  const markerText = readFileSync(markerPathOf(ws), "utf8");
  expect(markerText).not.toContain(ws.hostRoot);
  expect(markerText).not.toContain(ws.stateRoot);
  const backupPath = marker.backupPath;
  expect(typeof backupPath).toBe("string");
  if (typeof backupPath !== "string") throw new Error("marker backupPath is not a string");
  expect(backupPath).toBe(backupNameOf(expectedDigest));
  expect(backupPath.startsWith("/")).toBe(false);
  expect(backupPath.includes("/")).toBe(false);
  expect(backupPath).not.toContain(ws.stateRoot);
  expect(backupPath).not.toContain(ws.hostRoot);
  expect(marker.backupDigest).toBe(expectedDigest);
  const backupPathResolved = join(ws.stateRoot, backupPath);
  expect(existsSync(backupPathResolved)).toBe(true);
  if (process.platform !== "win32") expect(fileMode(backupPathResolved)).toBe(0o600);
  return { marker, backupPath, backupPathResolved };
};

describe("AC-07 security — daemon start ensures the state service on the daemon build", () => {
  test("an absent service is started with the daemon state-directory binding and reports ready only on live lock, socket status and migrated verdict after a not-migrated store", async () => {
    const ws = makeWorkspace("daemon-start");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      expect(existsSync(markerPathOf(ws))).toBe(false);
      expect(existsSync(join(ws.stateRoot, backupNameOf(digest)))).toBe(false);

      const started = await daemonStart(ws);
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
      const daemonPid = daemonStartPid(started);
      ws.trackPid(daemonPid ?? 0);
      expect(daemonPid).toBeDefined();

      const status = await runJson(ws, ["state", "service", "status"]);
      expect(status.run.exitCode, `${status.run.stdout}\n${status.run.stderr}`).toBe(0);
      const statusAfterStart = dataOf(status.envelope);
      expect(statusAfterStart.running).toBe(true);
      const ready = await waitForServiceReady(ws, 3_000);
      expect(ready.lock.buildId).toBe(DAEMON_BUILD_ID);
      expect(isAlive(ready.lock.pid)).toBe(true);
      expect(ready.lock.pid).not.toBe(daemonPid);

      const shard = statusAfterStart.shard;
      expect(isObject(shard) ? shard.state : undefined).toBe("migrated");

      const { marker, backupPathResolved } = expectMarkerBackup(
        ws,
        digest,
        records.length,
        Buffer.byteLength(seeded.text),
      );
      const backupBytes = readFileSync(backupPathResolved);
      const ledgerBytes = readFileSync(ledgerPathOf(ws));
      // The backup holds the migration extent (the seeded composed source);
      // daemon start legitimately appends daemon records after ensure, so the
      // ledger grows beyond the backup while the backup and marker keep the
      // migration extent identity and no second backup is written.
      expect(backupBytes.equals(Buffer.from(seeded.text))).toBe(true);
      expect(sourceDigestOf(backupBytes.toString("utf8"))).toBe(digest);
      expect(ledgerBytes.length).toBeGreaterThan(backupBytes.length);
      expect(ledgerBytes.subarray(0, backupBytes.length).equals(backupBytes)).toBe(true);
      expect(marker.sourceDigest).toBe(digest);
      expect(marker.backupDigest).toBe(digest);
      expect(marker.recordCount).toBe(records.length);
      expect(marker.byteCount).toBe(Buffer.byteLength(seeded.text));
      expect(
        readdirSync(ws.stateRoot).filter((name) => name.startsWith("migration-backup.")),
      ).toEqual([backupNameOf(digest)]);

      const read = queryService(ws, {
        operation: "readRecords",
        readRecords: { atSeq: records.length },
      });
      const servedRecords = isObject(read?.body) ? read.body.records : undefined;
      expect(Array.isArray(servedRecords)).toBe(true);
      const servedOrdinals = (Array.isArray(servedRecords) ? servedRecords : []).map((entry) =>
        isObject(entry) && isObject(entry.payload) ? entry.payload.priority : undefined,
      );
      expect(servedOrdinals).toEqual([1, 2, 3]);

      const unit = renderStateServiceUnit({
        binary: "/usr/local/bin/jaiship",
        stateDirectory: ws.stateRoot,
        environmentName: STATE_DIR_ENV,
        unit: stateServiceUnitName("jaiship"),
      });
      expect(unit).toContain("KillMode=process");
      expect(unit).not.toContain("PartOf");
      expect(unit).not.toContain("BindsTo");
      expect(unit).not.toContain("Requires=");
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 data/security — daemon build replacement, slow and failing first migration, silent service timeout", () => {
  test("a live different-build service is stopped cleanly with one SIGTERM and replaced by the daemon build", async () => {
    const ws = makeWorkspace("daemon-replace");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const backupPath = backupPathOf(ws, digest);
      expect(existsSync(backupPath)).toBe(true);
      const backupBefore = readFileSync(backupPath);
      const markerBefore = readFileSync(markerPathOf(ws), "utf8");
      const oldService = await startProductionService(ws);
      const oldPid = oldService.child.pid;
      const oldLock = rewriteLockBuildId(ws, "old-build");
      expect(readLockFile(ws.hostRoot)?.buildId).toBe("old-build");
      if (oldPid !== undefined) ws.trackPid(oldPid);

      const started = await daemonStart(ws);
      ws.trackPid(daemonStartPid(started) ?? 0);
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
      expect(oldPid).toBeDefined();
      const afterStartLock = readLockFile(ws.hostRoot);
      expect(afterStartLock?.buildId).toBe(DAEMON_BUILD_ID);
      expect(afterStartLock?.pid).not.toBe(oldPid);
      if (oldPid !== undefined) {
        await waitUntil(
          () => (isAlive(oldPid) ? undefined : true),
          3_000,
          "old-build service stop",
        );
      }
      const replaced = await waitForServiceReady(ws, 3_000);
      expect(replaced.lock.buildId).toBe(DAEMON_BUILD_ID);
      expect(replaced.lock.pid).not.toBe(oldLock.pid);
      expect(replaced.lock.token).not.toBe(oldLock.token);
      expect(oldLock.scope).toBe(daemonScopeDigest(ws.stateRoot));
      expect((replaced.lock as LockRecordView).scope).toBe(daemonScopeDigest(ws.stateRoot));
      const { marker } = expectMarkerBackup(
        ws,
        digest,
        records.length,
        Buffer.byteLength(seeded.text),
      );
      const ledgerBytesAfter = readFileSync(ledgerPathOf(ws));
      // Daemon start appends daemon records to the group store after the
      // migration extent: the backup and marker stay byte-identical to the
      // first migration, the ledger keeps that extent as its leading bytes,
      // the marker keeps the migration extent identity and no second backup
      // is written.
      expect(ledgerBytesAfter.length).toBeGreaterThan(backupBefore.length);
      expect(ledgerBytesAfter.subarray(0, backupBefore.length).equals(backupBefore)).toBe(true);
      expect(readFileSync(backupPath).equals(backupBefore)).toBe(true);
      expect(readFileSync(markerPathOf(ws), "utf8")).toBe(markerBefore);
      expect(marker.sourceDigest).toBe(digest);
      expect(marker.backupDigest).toBe(digest);
      expect(
        readdirSync(ws.stateRoot).filter((name) => name.startsWith("migration-backup.")),
      ).toEqual([backupNameOf(digest)]);
      const statusAfterReplace = await runJson(ws, ["state", "service", "status"]);
      expect(
        statusAfterReplace.run.exitCode,
        `${statusAfterReplace.run.stdout}\n${statusAfterReplace.run.stderr}`,
      ).toBe(0);
      const replaceData = dataOf(statusAfterReplace.envelope);
      expect(replaceData.running).toBe(true);
      expect(isObject(replaceData.shard) ? replaceData.shard.state : undefined).toBe("migrated");
      await oldService.stop();
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);

  test("a slow not-migrated first migration waits beyond the 5,000 ms empty/migrated readiness bound until the service is ready", async () => {
    const ws = makeWorkspace("daemon-slow");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(ws, records);
      const wrapper = writeSlowWrapper(ws);
      const startedAt = Date.now();
      const started = await daemonStart(ws, { entry: wrapper, timeoutMs: 25_000 });
      const elapsedMs = Date.now() - startedAt;
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
      ws.trackPid(daemonStartPid(started) ?? 0);
      expect(elapsedMs).toBeGreaterThanOrEqual(5_000);
      const ready = await waitForServiceReady(ws, 3_000);
      expect(ready.lock.buildId).toBe(DAEMON_BUILD_ID);
      expect(isObject(ready.status)).toBe(true);
      const status = await runJson(ws, ["state", "service", "status"]);
      const data = dataOf(status.envelope);
      expect(data.running).toBe(true);
      expect(isObject(data.shard) ? data.shard.state : undefined).toBe("migrated");
      expect(readMarker(ws)).toBeDefined();
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);

  test("a failing first migration (corrupt or foreign backup file) fails daemon start closed, releases the daemon lock and names the refusal and remedy", async () => {
    const ws = makeWorkspace("daemon-fail");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const backupPath = backupPathOf(ws, digest);
      writeFileSync(backupPath, "foreign backup contents\n", { mode: 0o600 });
      const foreignBytes = readFileSync(backupPath);

      const started = await daemonStart(ws);
      ws.trackPid(daemonStartPid(started) ?? 0);
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).not.toBe(0);
      const output = `${started.stdout}\n${started.stderr}`;
      expect(output).toContain("state.schema.mismatch");
      expect(output).toMatch(/move it aside/i);
      expect(output).toContain("state service migrate");
      expect(output).toContain(backupNameOf(digest));
      expect(output).toContain(String(Buffer.byteLength(seeded.text)));
      expect(output).toContain(digest);
      expect(Buffer.compare(readFileSync(backupPath), foreignBytes)).toBe(0);
      expect(existsSync(markerPathOf(ws))).toBe(false);
      expect(existsSync(snapshotPathOf(ws))).toBe(false);
      expect(existsSync(daemonLockPathOf(ws))).toBe(false);
      expect(readLockFile(ws.hostRoot)).toBeUndefined();
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);

  test("a same-build live lock that never answers fails daemon start, releases its lock and names state service stop then retry without signalling or replacing it", async () => {
    const ws = makeWorkspace("daemon-silent");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const silent = spawnSilentProcess(ws);
      if (silent.pid === undefined) throw new Error("fixture: silent-process spawn failed");
      writeLockRecord(ws, {
        token: "silent-lock",
        pid: silent.pid,
        processStartMs: processStartMsOf(silent.pid),
        buildId: DAEMON_BUILD_ID,
        scope: daemonScopeDigest(ws.stateRoot),
        acquiredAtMs: Date.now(),
      });
      const originalLock = readFileSync(lockPathOf(ws), "utf8");

      const startedAt = Date.now();
      const started = await daemonStart(ws, { timeoutMs: 20_000 });
      ws.trackPid(daemonStartPid(started) ?? 0);
      const elapsedMs = Date.now() - startedAt;
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).not.toBe(0);
      expect(elapsedMs).toBeGreaterThanOrEqual(5_000);
      const output = `${started.stdout}\n${started.stderr}`.toLowerCase();
      expect(output).toContain("state service stop");
      expect(output).toContain("retry");
      expect(isAlive(silent.pid)).toBe(true);
      expect(readFileSync(lockPathOf(ws), "utf8")).toBe(originalLock);
      expect(existsSync(daemonLockPathOf(ws))).toBe(false);
      expect(loadVerifiedStateServiceEngine({ text: seeded.text }).ok).toBe(true);
      expect(existsSync(markerPathOf(ws))).toBe(true);
    } finally {
      const lock = readLockFile(ws.hostRoot);
      if (lock !== undefined && lock.token !== "silent-lock") killPid(lock.pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 security/data — drain and immediate daemon stops stop the state service without signalling a lane", () => {
  for (const mode of ["drain", "immediate"] as const) {
    test(`${mode} stop stops the state service cleanly with final snapshot and lock release while the lane process stays alive`, async () => {
      const ws = makeWorkspace(`daemon-stop-${mode}`);
      try {
        const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
        seedLedger(ws, records);
        const started = await daemonStart(ws);
        expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
        const daemonPid = daemonStartPid(started);
        ws.trackPid(daemonPid ?? 0);
        expect(daemonPid).toBeDefined();
        const serviceStatus = await runJson(ws, ["state", "service", "status"]);
        expect(
          dataOf(serviceStatus.envelope).running,
          `${serviceStatus.run.stdout}\n${serviceStatus.run.stderr}`,
        ).toBe(true);
        const serviceReady = await waitForServiceReady(ws, 3_000);
        expect(serviceReady.lock.buildId).toBe(DAEMON_BUILD_ID);

        const laneProcess = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
          cwd: ws.repo,
          env: ws.environment,
          stdio: "ignore",
        });
        ws.trackChild(laneProcess);
        if (laneProcess.pid === undefined) throw new Error("fixture: lane-process spawn failed");
        ws.trackPid(laneProcess.pid);

        const laneRef = "GH-542";
        const appended = queryService(ws, {
          operation: "append",
          append: {
            kind: "daemon.lane",
            recordKey: `daemon.lanes:${laneRef}`,
            payload: laneRecordPayload(laneRef),
          },
        });
        expect(appended?.operation).toBe("append");

        const stopRun = await runBin(ws, ["--json", "daemon", "stop", "--mode", mode]);
        expect(stopRun.exitCode, `${stopRun.stdout}\n${stopRun.stderr}`).toBe(0);
        await waitForDaemonExit(daemonPid);

        const lane = latestLaneRecord(ws, laneRef);
        expect(lane).toBeDefined();
        if (mode === "drain") {
          expect(lane?.state).toBe("detached");
        } else {
          expect(lane?.state).toBe("delivering");
        }
        expect(isAlive(laneProcess.pid)).toBe(true);
        expect(readStateServiceLock(createNodeServiceEdge(), lockPathOf(ws))).toBeUndefined();
        expect(existsSync(snapshotPathOf(ws))).toBe(true);
        const instances = ledgerRecordsOf(ws).filter((record) => record.kind === "daemon.instance");
        const latestInstance = instances.at(-1);
        const operation = isObject(latestInstance?.payload)
          ? latestInstance.payload.operation
          : undefined;
        expect(operation).toBe(mode === "drain" ? "released" : "immediate-stop");
        expect(stopRun.stdout).not.toContain(laneRef);
      } finally {
        const pid = readLockFile(ws.hostRoot)?.pid;
        if (pid !== undefined) killPid(pid, "SIGTERM");
        ws.dispose();
      }
    }, 30_000);
  }
});

describe("AC-07 data — first start migrates once with an extent-named verified relative backup", () => {
  test("first start writes the relative verified backup before serving and an append between starts stays migrated with no rewrite", async () => {
    const ws = makeWorkspace("migration-first");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const service = await startProductionService(ws);
      try {
        const { backupPathResolved } = expectMarkerBackup(
          ws,
          digest,
          records.length,
          Buffer.byteLength(seeded.text),
        );
        expect(
          Buffer.compare(readFileSync(backupPathResolved), readFileSync(ledgerPathOf(ws))),
        ).toBe(0);
        expect(existsSync(snapshotPathOf(ws))).toBe(true);
        const snapshotMode = fileMode(snapshotPathOf(ws));
        expect(snapshotMode).toBe(0o600);
      } finally {
        await service.stop();
      }
      expect(readStateServiceLock(createNodeServiceEdge(), lockPathOf(ws))).toBeUndefined();
      expect(existsSync(snapshotPathOf(ws))).toBe(true);

      const markerBefore = readFileSync(markerPathOf(ws));
      const backupBefore = readFileSync(backupPathOf(ws, digest));
      const appendedText = appendRecords(ws, seeded.text, [queueEntryRecord(4)]);

      const statusAfter = await runJson(ws, ["state", "service", "status"]);
      expect(statusAfter.run.exitCode).toBe(0);
      const statusData = dataOf(statusAfter.envelope);
      expect(isObject(statusData.shard) ? statusData.shard.state : undefined).toBe("migrated");

      const ensured = await runJson(ws, ["state", "service", "ensure"]);
      expect(ensured.run.exitCode, `${ensured.run.stdout}\n${ensured.run.stderr}`).toBe(0);
      const ensureData = dataOf(ensured.envelope);
      expect(ensureData.result).toBe("already-current");
      expect([0, 1]).toContain(Number(ensureData.snapshotsWritten));
      expect(ensureData.started).toBe(false);
      expect(isObject(ensureData.service) ? ensureData.service.state : undefined).toBe(
        "not-running",
      );
      expect(readFileSync(markerPathOf(ws)).equals(markerBefore)).toBe(true);
      expect(readFileSync(backupPathOf(ws, digest)).equals(backupBefore)).toBe(true);
      expect(readStateServiceLock(createNodeServiceEdge(), lockPathOf(ws))).toBeUndefined();

      const second = await startProductionService(ws);
      try {
        const read = queryService(ws, {
          operation: "readRecords",
          readRecords: { atSeq: 4 },
        });
        const served = isObject(read?.body) ? read.body.records : undefined;
        const servedOrdinals = (Array.isArray(served) ? served : []).map((entry) =>
          isObject(entry) && isObject(entry.payload) ? entry.payload.priority : undefined,
        );
        expect(servedOrdinals).toEqual([1, 2, 3, 4]);
        expect(readFileSync(markerPathOf(ws)).equals(markerBefore)).toBe(true);
        expect(readFileSync(backupPathOf(ws, digest)).equals(backupBefore)).toBe(true);
        const loaded = loadVerifiedStateServiceEngine({ text: appendedText });
        expect(loaded.ok).toBe(true);
      } finally {
        await second.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a pre-GH-542 marker without backup facts reads migrated with no backup written", async () => {
    const ws = makeWorkspace("migration-pre-gh");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const legacyMarker = {
        schema: STATE_SERVICE_MIGRATION_SCHEMA,
        sourceDigest: digest,
        byteCount: Buffer.byteLength(seeded.text),
        recordCount: records.length,
        perRootCounts: { [WORKSPACE_ID]: records.length },
        completedAt: "2026-12-15T10:00:00Z",
      };
      writeFileSync(markerPathOf(ws), `${JSON.stringify(legacyMarker)}\n`, { mode: 0o600 });
      const legacyBytes = readFileSync(markerPathOf(ws));

      const status = await runJson(ws, ["state", "service", "status"]);
      expect(status.run.exitCode).toBe(0);
      const statusData = dataOf(status.envelope);
      expect(isObject(statusData.shard) ? statusData.shard.state : undefined).toBe("migrated");

      const ensured = await runJson(ws, ["state", "service", "ensure"]);
      expect(ensured.run.exitCode, `${ensured.run.stdout}\n${ensured.run.stderr}`).toBe(0);
      const ensureData = dataOf(ensured.envelope);
      expect(ensureData.result).toBe("already-current");
      expect(readFileSync(markerPathOf(ws)).equals(legacyBytes)).toBe(true);
      expect(existsSync(backupPathOf(ws, digest))).toBe(false);
      const backups = readdirSync(ws.stateRoot).filter((name) =>
        name.startsWith("migration-backup."),
      );
      expect(backups).toEqual([]);
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 data/security — backup collisions, corrupt or foreign refusal, repair and orphan retention", () => {
  test("identical backup bytes are verified and reused without a write; a corrupt or foreign file is refused untouched with the move-aside remedy under state.schema.mismatch and repaired after moving it aside", async () => {
    const ws = makeWorkspace("migration-collision");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const backupPath = backupPathOf(ws, digest);
      writeFileSync(backupPath, seeded.text, { mode: 0o600 });
      const oldTime = new Date("2020-01-01T00:00:00Z");
      utimesSync(backupPath, oldTime, oldTime);
      const reusedMtime = statSync(backupPath).mtimeMs;

      const reused = await runJson(ws, ["state", "service", "migrate"]);
      expect(reused.run.exitCode, `${reused.run.stdout}\n${reused.run.stderr}`).toBe(0);
      const reusedData = dataOf(reused.envelope);
      expect(reusedData.result).toBe("migrated");
      expect(reusedData.snapshotsWritten).toBe(1);
      const marker = readMarker(ws);
      expect(marker?.backupPath).toBe(backupNameOf(digest));
      expect(marker?.backupDigest).toBe(digest);
      expect(statSync(backupPath).mtimeMs).toBe(reusedMtime);
      expect(readFileSync(backupPath, "utf8")).toBe(seeded.text);
    } finally {
      ws.dispose();
    }

    const corruptWs = makeWorkspace("migration-corrupt");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(corruptWs, records);
      const digest = sourceDigestOf(seeded.text);
      const backupPath = backupPathOf(corruptWs, digest);
      const foreignText = "FOREIGN-CORRUPT-BACKUP-CONTENT\n";
      writeFileSync(backupPath, foreignText, { mode: 0o600 });
      const foreignBytes = readFileSync(backupPath);

      const refused = await runJson(corruptWs, ["state", "service", "migrate"]);
      expect(refused.run.exitCode, `${refused.run.stdout}\n${refused.run.stderr}`).not.toBe(0);
      const error = errorOf(refused.envelope);
      expect(error.code).toBe("state.schema.mismatch");
      expect(error.retryable).toBe(false);
      expect(error.consequence).toBe("not_landed");
      expect(String(error.remediationHint ?? "")).toMatch(/compatible version|migrate/i);
      const output = `${refused.run.stdout}\n${refused.run.stderr}`;
      expect(output).toContain(backupNameOf(digest));
      expect(output).toContain(String(Buffer.byteLength(seeded.text)));
      expect(output).toContain(digest);
      expect(output).toMatch(/move it aside/i);
      expect(output).toContain("state service migrate");
      expect(readFileSync(backupPath).equals(foreignBytes)).toBe(true);
      expect(existsSync(markerPathOf(corruptWs))).toBe(false);
      expect(existsSync(snapshotPathOf(corruptWs))).toBe(false);

      const orphanPath = join(corruptWs.stateRoot, `${backupNameOf(digest)}.orphan`);
      renameSync(backupPath, orphanPath);
      const repaired = await runJson(corruptWs, ["state", "service", "migrate"]);
      expect(repaired.run.exitCode, `${repaired.run.stdout}\n${repaired.run.stderr}`).toBe(0);
      expect(dataOf(repaired.envelope).result).toBe("migrated");
      const { backupPathResolved } = expectMarkerBackup(
        corruptWs,
        digest,
        records.length,
        Buffer.byteLength(seeded.text),
      );
      expect(readFileSync(backupPathResolved, "utf8")).toBe(seeded.text);
      expect(existsSync(orphanPath)).toBe(true);
      expect(readFileSync(orphanPath, "utf8")).toBe(foreignText);
    } finally {
      corruptWs.dispose();
    }
  }, 30_000);

  test("a backup write/verify failure removes any partial file and refuses with no snapshot, marker or listener", async () => {
    const ws = makeWorkspace("migration-guard");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const backupPath = backupPathOf(ws, digest);
      mkdirSync(backupPath, { recursive: true, mode: 0o700 });

      const refused = await runJson(ws, ["state", "service", "migrate"]);
      expect(refused.run.exitCode, `${refused.run.stdout}\n${refused.run.stderr}`).not.toBe(0);
      expect(existsSync(markerPathOf(ws))).toBe(false);
      expect(existsSync(snapshotPathOf(ws))).toBe(false);
      expect(existsSync(lockPathOf(ws))).toBe(false);
      const leftovers = readdirSync(ws.stateRoot).filter(
        (name) =>
          name !== `header.${WORKSPACE_ENCODED}.json` &&
          name !== `ledger.${WORKSPACE_ENCODED}.jsonl` &&
          name !== backupNameOf(digest),
      );
      expect(leftovers).toEqual([]);
      expect(existsSync(backupPath)).toBe(true);
      expect(statSync(backupPath).isDirectory()).toBe(true);
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("post-split, interrupted-then-appended and restored-beneath-marker states each take their own extent-named backup and keep earlier backups orphaned", async () => {
    const restored = makeWorkspace("migration-restored");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(restored, records);
      const digestA = sourceDigestOf(seeded.text);
      const first = await runJson(restored, ["state", "service", "migrate"]);
      expect(first.run.exitCode, `${first.run.stdout}\n${first.run.stderr}`).toBe(0);
      const backupA = backupPathOf(restored, digestA);
      expect(existsSync(backupA), "first migration backup must exist").toBe(true);
      const backupABytes = readFileSync(backupA);

      // A store restored to an earlier extent beneath the existing marker.
      const restoredText = records.slice(0, 2).map(serializeRecord).join("");
      writeFileSync(ledgerPathOf(restored), restoredText, { mode: 0o600 });
      const digestB = sourceDigestOf(restoredText);
      expect(digestB).not.toBe(digestA);
      const repaired = await runJson(restored, ["state", "service", "migrate"]);
      expect(repaired.run.exitCode, `${repaired.run.stdout}\n${repaired.run.stderr}`).toBe(0);
      expect(dataOf(repaired.envelope).result).toBe("migrated");
      const marker = readMarker(restored);
      expect(marker?.sourceDigest).toBe(digestB);
      expect(marker?.backupPath).toBe(backupNameOf(digestB));
      const backupB = backupPathOf(restored, digestB);
      expect(existsSync(backupB), "restored-store backup must exist").toBe(true);
      expect(readFileSync(backupB, "utf8")).toBe(restoredText);
      expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
      expect(marker?.backupPath).not.toBe(backupNameOf(digestA));
    } finally {
      restored.dispose();
    }

    const interrupted = makeWorkspace("migration-interrupted");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(interrupted, records);
      const digestA = sourceDigestOf(seeded.text);
      const backupA = backupPathOf(interrupted, digestA);
      writeFileSync(backupA, seeded.text, { mode: 0o600 });
      const backupABytes = readFileSync(backupA);
      // The backup landed, then the process died before the marker and an
      // offline append moved the extent.
      const appendedText = appendRecords(interrupted, seeded.text, [queueEntryRecord(4)]);
      const digestB = sourceDigestOf(appendedText);
      const migrated = await runJson(interrupted, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      expect(dataOf(migrated.envelope).result).toBe("migrated");
      const marker = readMarker(interrupted);
      expect(marker?.sourceDigest).toBe(digestB);
      expect(marker?.backupPath).toBe(backupNameOf(digestB));
      const interruptedBackupB = backupPathOf(interrupted, digestB);
      expect(existsSync(interruptedBackupB), "appended extent backup must exist").toBe(true);
      expect(readFileSync(interruptedBackupB, "utf8")).toBe(appendedText);
      expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
    } finally {
      interrupted.dispose();
    }

    const split = makeWorkspace("migration-post-split");
    try {
      const changeRef = "GH-542";
      const splitRecords = [
        queueEntryRecord(1),
        buildRecord("phase.transition", `phase.transitions:${changeRef}`, 2, { changeRef }),
      ];
      const seeded = seedLedger(split, splitRecords);
      const digestA = sourceDigestOf(seeded.text);
      const first = await runJson(split, ["state", "service", "migrate"]);
      expect(first.run.exitCode, `${first.run.stdout}\n${first.run.stderr}`).toBe(0);
      const backupA = backupPathOf(split, digestA);
      expect(existsSync(backupA), "pre-split migration backup must exist").toBe(true);
      const backupABytes = readFileSync(backupA);

      const splitRun = await runJson(split, ["state", "split"]);
      expect(splitRun.run.exitCode, `${splitRun.run.stdout}\n${splitRun.run.stderr}`).toBe(0);
      const postSplitText = readFileSync(ledgerPathOf(split), "utf8");
      const digestB = sourceDigestOf(postSplitText);
      expect(digestB).not.toBe(digestA);

      const status = await runJson(split, ["state", "service", "status"]);
      const statusData = dataOf(status.envelope);
      expect(isObject(statusData.shard) ? statusData.shard.state : undefined).toBe("not-migrated");

      const remigrated = await runJson(split, ["state", "service", "migrate"]);
      expect(remigrated.run.exitCode, `${remigrated.run.stdout}\n${remigrated.run.stderr}`).toBe(0);
      expect(dataOf(remigrated.envelope).result).toBe("migrated");
      const marker = readMarker(split);
      expect(marker?.sourceDigest).toBe(digestB);
      expect(marker?.backupPath).toBe(backupNameOf(digestB));
      const backupB = backupPathOf(split, digestB);
      expect(existsSync(backupB), "post-split extent backup must exist").toBe(true);
      expect(readFileSync(backupB, "utf8")).toBe(postSplitText);
      expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
    } finally {
      split.dispose();
    }
  }, 30_000);

  test("dry-run writes no backup and migrate repairs every reachable not-migrated store", async () => {
    const ws = makeWorkspace("migration-dry");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const dry = await runJson(ws, ["state", "service", "migrate", "--dry-run"]);
      expect(dry.run.exitCode, `${dry.run.stdout}\n${dry.run.stderr}`).toBe(0);
      expect(dataOf(dry.envelope).result).toBe("dry-run");
      expect(existsSync(backupPathOf(ws, digest))).toBe(false);
      expect(existsSync(markerPathOf(ws))).toBe(false);
      expect(existsSync(snapshotPathOf(ws))).toBe(false);

      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      expect(dataOf(migrated.envelope).result).toBe("migrated");
      expectMarkerBackup(ws, digest, records.length, Buffer.byteLength(seeded.text));
      const status = await runJson(ws, ["state", "service", "status"]);
      const statusData = dataOf(status.envelope);
      expect(isObject(statusData.shard) ? statusData.shard.state : undefined).toBe("migrated");
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 data/security — install status visibility is additive and read-only", () => {
  test("install status payload and human output carry service and shard groups from the one verdict, stay read-only, exit 0 and keep an appended store migrated", async () => {
    const ws = makeWorkspace("install-status-ready");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode).toBe(0);
      appendRecords(ws, seeded.text, [queueEntryRecord(4)]);
      const service = await startProductionService(ws);
      try {
        const before = snapshotTree(ws.stateRoot);
        const status = await runJson(ws, ["install", "status"]);
        expect(status.run.exitCode, `${status.run.stdout}\n${status.run.stderr}`).toBe(0);
        const data = dataOf(status.envelope);
        const serviceGroup = data.service;
        const shardGroup = data.shard;
        expect(isObject(serviceGroup) ? serviceGroup.state : undefined).toBe("running");
        expect(isObject(shardGroup) ? shardGroup.state : undefined).toBe("migrated");
        if (isObject(serviceGroup) && serviceGroup.pid !== undefined) {
          expect(serviceGroup.pid).toBe(service.child.pid);
        }

        const human = await runBin(ws, ["install", "status"]);
        expect(human.exitCode, `${human.stdout}\n${human.stderr}`).toBe(0);
        const serviceLine = human.stdout.split("\n").find((line) => /^service:/u.test(line));
        const shardLine = human.stdout.split("\n").find((line) => /^shard:/u.test(line));
        expect(serviceLine).toBeDefined();
        expect(shardLine).toBeDefined();
        expect(serviceLine?.toLowerCase()).toContain("running");
        expect(shardLine?.toLowerCase()).toContain("migrated");
        expect(snapshotTree(ws.stateRoot)).toBe(before);
      } finally {
        await service.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("install status reports not-running and not-migrated with the start and migrate remedies, exit 0 and no state writes", async () => {
    const ws = makeWorkspace("install-status-down");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(ws, records);
      const before = snapshotTree(ws.stateRoot);
      const status = await runJson(ws, ["install", "status"]);
      expect(status.run.exitCode, `${status.run.stdout}\n${status.run.stderr}`).toBe(0);
      const data = dataOf(status.envelope);
      const serviceGroup = data.service;
      const shardGroup = data.shard;
      expect(isObject(serviceGroup) ? serviceGroup.state : undefined).toBe("not-running");
      expect(String(isObject(serviceGroup) ? serviceGroup.next : "")).toContain(
        "state service start",
      );
      expect(isObject(shardGroup) ? shardGroup.state : undefined).toBe("not-migrated");
      expect(String(isObject(shardGroup) ? shardGroup.next : "")).toContain(
        "state service migrate",
      );
      const human = await runBin(ws, ["install", "status"]);
      expect(human.exitCode).toBe(0);
      const serviceLine = human.stdout.split("\n").find((line) => /^service:/u.test(line));
      const shardLine = human.stdout.split("\n").find((line) => /^shard:/u.test(line));
      expect(serviceLine?.toLowerCase()).toContain("not-running");
      expect(serviceLine).toContain("state service start");
      expect(shardLine?.toLowerCase()).toContain("not-migrated");
      expect(shardLine).toContain("state service migrate");
      expect(snapshotTree(ws.stateRoot)).toBe(before);
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 security/data — production-mounted doctor reports service and shard state read-only", () => {
  test("production doctor is registered and mounted; ready facts are ok naming service running and shard migrated and the check is bounded and read-only", async () => {
    const ws = makeWorkspace("doctor-ready");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode).toBe(0);
      const service = await startProductionService(ws);
      try {
        const before = snapshotTree(ws.stateRoot);
        const { state } = await runProductionDoctor(ws);
        expect(state.verdict).toBe("ok");
        expect(state.detail.toLowerCase()).toContain("running");
        expect(state.detail.toLowerCase()).toContain("migrated");
        expect(state.detail.length).toBeLessThanOrEqual(200);
        expect((state.fixHint ?? "").length).toBeLessThanOrEqual(200);
        expect(snapshotTree(ws.stateRoot)).toBe(before);
        for (const reason of state.evidence.reasons) {
          expect(DOCTOR_EVIDENCE_REASONS as readonly string[]).toContain(reason);
        }
      } finally {
        await service.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("production doctor fails the state check with the start fix hint when the service is not running and the shard is migrated, read-only within caps", async () => {
    const ws = makeWorkspace("doctor-down-service");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode).toBe(0);
      const before = snapshotTree(ws.stateRoot);
      const { state } = await runProductionDoctor(ws);
      expect(state.verdict).toBe("fail");
      const hint = (state.fixHint ?? "").toLowerCase();
      expect(hint).toMatch(/state service start|daemon/u);
      expect(state.detail.length).toBeLessThanOrEqual(200);
      expect((state.fixHint ?? "").length).toBeLessThanOrEqual(200);
      expect(snapshotTree(ws.stateRoot)).toBe(before);
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("production doctor fails the state check with the migrate fix hint when the service is running and the shard is not migrated, read-only within caps", async () => {
    const ws = makeWorkspace("doctor-down-shard");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode).toBe(0);
      const service = await startProductionService(ws);
      try {
        rmSync(markerPathOf(ws));
        const before = snapshotTree(ws.stateRoot);
        const { state } = await runProductionDoctor(ws);
        expect(state.verdict).toBe("fail");
        const hint = (state.fixHint ?? "").toLowerCase();
        expect(hint).toContain("state service migrate");
        expect(state.detail.length).toBeLessThanOrEqual(200);
        expect((state.fixHint ?? "").length).toBeLessThanOrEqual(200);
        expect(snapshotTree(ws.stateRoot)).toBe(before);
      } finally {
        await service.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("no secret, credential or absolute host path leaks through the backup marker, status output or the doctor state check", async () => {
    const ws = makeWorkspace("no-leak", { GITHUB_TOKEN: SECRET_CANARY });
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode).toBe(0);
      const marker = expectMarkerBackup(ws, digest, records.length, Buffer.byteLength(seeded.text));
      expect(marker.backupPath.startsWith("/")).toBe(false);
      expect(marker.backupPath.includes("/")).toBe(false);
      const markerText = readFileSync(markerPathOf(ws), "utf8");
      expect(markerText).not.toContain(SECRET_CANARY);
      expect(markerText).not.toContain(ws.hostRoot);
      expect(markerText).not.toContain(ws.stateRoot);

      const status = await runJson(ws, ["state", "service", "status"]);
      const statusText = `${status.run.stdout}\n${status.run.stderr}`;
      expect(statusText).not.toContain(SECRET_CANARY);
      const statusData = dataOf(status.envelope);
      expect(String(isObject(statusData.service) ? statusData.service.next : "")).not.toContain(
        ws.hostRoot,
      );
      expect(String(isObject(statusData.shard) ? statusData.shard.next : "")).not.toContain(
        ws.stateRoot,
      );

      const ensured = await runJson(ws, ["state", "service", "ensure"]);
      expect(`${ensured.run.stdout}\n${ensured.run.stderr}`).not.toContain(SECRET_CANARY);

      const installStatus = await runJson(ws, ["install", "status"]);
      expect(`${installStatus.run.stdout}\n${installStatus.run.stderr}`).not.toContain(
        SECRET_CANARY,
      );

      const { state } = await runProductionDoctor(ws);
      const stateText = JSON.stringify(state);
      expect(stateText).not.toContain(SECRET_CANARY);
      expect(state.detail).not.toContain(ws.stateRoot);
      expect(state.detail).not.toContain(ws.hostRoot);
      expect(state.fixHint ?? "").not.toContain(ws.stateRoot);
      expect(state.fixHint ?? "").not.toContain(ws.hostRoot);
      expect((state.detail ?? "").length).toBeLessThanOrEqual(200);
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 security — readiness probe needs no bun or node on PATH and owns the daemon root", () => {
  test("daemon start with no bun or node on PATH uses an in-process/runtime-resolved probe without a cast and writes an own-root lock with scope, processStartMs and matching socket root", async () => {
    const ws = makeWorkspace("daemon-path-free");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const runtimePath = renamedRuntimePath(ws);
      const wrapper = writeEntryWrapper(ws, runtimePath, "path-free-entry");
      const emptyBin = join(ws.base, "empty-bin");
      mkdirSync(emptyBin, { recursive: true, mode: 0o755 });

      const started = await runEntryProcess(ws, wrapper, ["--json", "daemon", "start"], {
        runtime: runtimePath,
        timeoutMs: 15_000,
        environment: { PATH: emptyBin },
      });
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
      ws.trackPid(daemonStartPid(started) ?? 0);
      const productionSource = readFileSync(join(ROOT, "packages/cli/src/production.ts"), "utf8");
      expect(productionSource).not.toMatch(/operation:\s*"status",[\s\S]{0,160}?\}\s*as\s+never/u);

      const ready = await waitForServiceReady(ws, 5_000);
      const lock = ready.lock as LockRecordView;
      expect(lock.buildId).toBe(DAEMON_BUILD_ID);
      expect(lock.scope).toBe(daemonScopeDigest(ws.stateRoot));
      expect(lock.processStartMs).toBe(processStartMsOf(lock.pid));
      const statusReply = queryService(ws, { operation: "status" });
      expect(statusReply?.operation).toBe("status");
      expect(statusReply?.body?.root).toBe(ws.stateRoot);

      const status = await runJson(ws, ["state", "service", "status"]);
      expect(status.run.exitCode, `${status.run.stdout}\n${status.run.stderr}`).toBe(0);
      const statusData = dataOf(status.envelope);
      expect(statusData.running).toBe(true);
      expect(isObject(statusData.shard) ? statusData.shard.state : undefined).toBe("migrated");
      expectMarkerBackup(ws, digest, records.length, Buffer.byteLength(seeded.text));
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 data — the start verdict depths and the read budget on a start", () => {
  test("a fresh-snapshot restart over a migrated appended store reads zero whole-ledger, extent or backup bytes and listens within the restart bound", async () => {
    const ws = makeWorkspace("restart-fresh");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const markerBefore = readFileSync(markerPathOf(ws));
      const backupBefore = readFileSync(backupPathOf(ws, sourceDigestOf(seeded.text)));

      const tail = Array.from({ length: 420 }, (_, index) =>
        queueEntryRecordAt(index + 4, 10 + index),
      );
      appendRecords(ws, seeded.text, tail);
      const refresh = await runJson(ws, ["state", "service", "migrate"]);
      expect(refresh.run.exitCode, `${refresh.run.stdout}\n${refresh.run.stderr}`).toBe(0);
      expect(dataOf(refresh.envelope).result).toBe("already-current");
      expect(readFileSync(markerPathOf(ws)).equals(markerBefore)).toBe(true);
      expect(readFileSync(backupPathOf(ws, sourceDigestOf(seeded.text))).equals(backupBefore)).toBe(
        true,
      );
      const marker = readMarker(ws);
      const markerByteCount = Number(marker?.byteCount ?? 0);
      expect(markerByteCount).toBeGreaterThan(0);

      const harness = buildCountingRuntime(ws);
      const started = await startRuntimeToListening(harness);
      expect("data" in started.result, JSON.stringify(started.result)).toBe(true);
      expect(started.elapsedMs).toBeLessThan(REPLAY_BOUND_MS);
      expect(started.counts.ledgerReadTexts).toBe(0);
      expect(started.counts.backupReadTexts).toBe(0);
      expect(started.counts.backupReadFroms).toBe(0);
      expect(started.counts.extentReads).toBe(0);
      for (const offset of started.counts.readFromOffsets) {
        expect(offset).toBeGreaterThan(markerByteCount);
      }
      expect(readFileSync(markerPathOf(ws)).equals(markerBefore)).toBe(true);
      expect(readFileSync(backupPathOf(ws, sourceDigestOf(seeded.text))).equals(backupBefore)).toBe(
        true,
      );
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a stale-snapshot start does one full load, evaluates the extent depth and reads no backup", async () => {
    const ws = makeWorkspace("restart-stale");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const markerBefore = readFileSync(markerPathOf(ws));
      const backupBefore = readFileSync(backupPathOf(ws, digest));
      appendRecords(ws, seeded.text, [queueEntryRecord(4)]);

      const harness = buildCountingRuntime(ws);
      const started = await startRuntimeToListening(harness);
      expect("data" in started.result, JSON.stringify(started.result)).toBe(true);
      expect(started.counts.ledgerReadTexts).toBeGreaterThanOrEqual(1);
      expect(started.counts.backupReadTexts).toBe(0);
      expect(started.counts.backupReadFroms).toBe(0);
      expect(readFileSync(markerPathOf(ws)).equals(markerBefore)).toBe(true);
      expect(readFileSync(backupPathOf(ws, digest)).equals(backupBefore)).toBe(true);
      expect(
        readdirSync(ws.stateRoot).filter((name) => name.startsWith("migration-backup.")),
      ).toEqual([backupNameOf(digest)]);
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a stale-snapshot start over a replaced longer extent migrates once at start with its own extent-named backup and leaves the earlier backup untouched", async () => {
    const ws = makeWorkspace("restart-replaced");
    try {
      const recordsA = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seededA = seedLedger(ws, recordsA);
      const digestA = sourceDigestOf(seededA.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const backupA = backupPathOf(ws, digestA);
      const backupABytes = readFileSync(backupA);
      const markerA = readMarker(ws);
      const markerByteCountA = Number(markerA?.byteCount ?? 0);

      const recordsB = Array.from({ length: 8 }, (_, index) =>
        queueEntryRecordAt(index + 1, 50 + index),
      );
      const textB = recordsB.map(serializeRecord).join("");
      expect(Buffer.byteLength(textB)).toBeGreaterThan(markerByteCountA);
      writeFileSync(ledgerPathOf(ws), textB, { mode: 0o600 });
      const digestB = sourceDigestOf(textB);
      expect(digestB).not.toBe(digestA);

      const service = await startProductionService(ws);
      try {
        const marker = expectMarkerBackup(ws, digestB, recordsB.length, Buffer.byteLength(textB));
        expect(marker.marker.sourceDigest).toBe(digestB);
        expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
        expect(existsSync(backupPathOf(ws, digestB))).toBe(true);
        expect(
          readdirSync(ws.stateRoot)
            .filter((name) => name.startsWith("migration-backup."))
            .sort(),
        ).toEqual([backupNameOf(digestA), backupNameOf(digestB)].sort());
        const read = queryService(ws, {
          operation: "readRecords",
          readRecords: { atSeq: recordsB.length },
        });
        const served = isObject(read?.body) ? read.body.records : undefined;
        const ordinals = (Array.isArray(served) ? served : []).map((entry) =>
          isObject(entry) && isObject(entry.payload) ? entry.payload.priority : undefined,
        );
        expect(ordinals).toEqual(recordsB.map((record) => record.payload.priority));
        const status = await runJson(ws, ["state", "service", "status"]);
        expect(
          isObject(dataOf(status.envelope).shard) ? dataOf(status.envelope).shard.state : undefined,
        ).toBe("migrated");
      } finally {
        await service.stop();
      }

      const markerBytes = readFileSync(markerPathOf(ws));
      const backupBBytes = readFileSync(backupPathOf(ws, digestB));
      const second = await startProductionService(ws);
      try {
        expect(readFileSync(markerPathOf(ws)).equals(markerBytes)).toBe(true);
        expect(readFileSync(backupPathOf(ws, digestB)).equals(backupBBytes)).toBe(true);
        expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
        expect(
          readdirSync(ws.stateRoot)
            .filter((name) => name.startsWith("migration-backup."))
            .sort(),
        ).toEqual([backupNameOf(digestA), backupNameOf(digestB)].sort());
      } finally {
        await second.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 data — the marker gate vectors and the lazy deleted-backup verdict", () => {
  test("an unparsable marker migrates once at start", async () => {
    const ws = makeWorkspace("gate-unparsable");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      writeFileSync(markerPathOf(ws), "{not-json\n", { mode: 0o600 });
      const service = await startProductionService(ws);
      try {
        expectMarkerBackup(ws, digest, records.length, Buffer.byteLength(seeded.text));
        const status = await runJson(ws, ["state", "service", "status"]);
        expect(status.run.exitCode, `${status.run.stdout}\n${status.run.stderr}`).toBe(0);
        expect(
          isObject(dataOf(status.envelope).shard) ? dataOf(status.envelope).shard.state : undefined,
        ).toBe("migrated");
      } finally {
        await service.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a marker whose byteCount exceeds the composed source size migrates once at start", async () => {
    const ws = makeWorkspace("gate-overlong");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const byteLength = Buffer.byteLength(seeded.text);
      writeFileSync(
        markerPathOf(ws),
        `${JSON.stringify({
          schema: STATE_SERVICE_MIGRATION_SCHEMA,
          sourceDigest: digest,
          byteCount: byteLength + 5_000,
          recordCount: records.length,
          perRootCounts: { [WORKSPACE_ID]: records.length },
          completedAt: "2026-12-15T10:00:00Z",
        })}\n`,
        { mode: 0o600 },
      );
      const service = await startProductionService(ws);
      try {
        const marker = expectMarkerBackup(ws, digest, records.length, byteLength);
        expect(marker.marker.byteCount).toBe(byteLength);
        const status = await runJson(ws, ["state", "service", "status"]);
        expect(
          isObject(dataOf(status.envelope).shard) ? dataOf(status.envelope).shard.state : undefined,
        ).toBe("migrated");
      } finally {
        await service.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a migrated appended store passes the marker gate with no rewrite and no new backup", async () => {
    const ws = makeWorkspace("gate-appended");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode).toBe(0);
      const markerBefore = readFileSync(markerPathOf(ws));
      const backupBefore = readFileSync(backupPathOf(ws, digest));
      appendRecords(ws, seeded.text, [queueEntryRecord(4)]);

      const service = await startProductionService(ws);
      try {
        expect(readFileSync(markerPathOf(ws)).equals(markerBefore)).toBe(true);
        expect(readFileSync(backupPathOf(ws, digest)).equals(backupBefore)).toBe(true);
        expect(
          readdirSync(ws.stateRoot).filter((name) => name.startsWith("migration-backup.")),
        ).toEqual([backupNameOf(digest)]);
        const read = queryService(ws, {
          operation: "readRecords",
          readRecords: { atSeq: 4 },
        });
        const served = isObject(read?.body) ? read.body.records : undefined;
        const ordinals = (Array.isArray(served) ? served : []).map((entry) =>
          isObject(entry) && isObject(entry.payload) ? entry.payload.priority : undefined,
        );
        expect(ordinals).toEqual([1, 2, 3, 4]);
        const status = await runJson(ws, ["state", "service", "status"]);
        expect(
          isObject(dataOf(status.envelope).shard) ? dataOf(status.envelope).shard.state : undefined,
        ).toBe("migrated");
      } finally {
        await service.stop();
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a fresh-snapshot start over a store whose backup was deleted serves, reported surfaces read not-migrated with next=migrate and migrate repairs it", async () => {
    const ws = makeWorkspace("deleted-backup");
    try {
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const backupPath = backupPathOf(ws, digest);
      rmSync(backupPath);

      const service = await startProductionService(ws);
      try {
        const status = await runJson(ws, ["state", "service", "status"]);
        expect(status.run.exitCode, `${status.run.stdout}\n${status.run.stderr}`).toBe(0);
        expect(dataOf(status.envelope).running).toBe(true);
        expect(
          existsSync(backupPath),
          "a fresh-snapshot start must not re-migrate or recreate the backup",
        ).toBe(false);
        expect(
          isObject(dataOf(status.envelope).shard) ? dataOf(status.envelope).shard.state : undefined,
        ).toBe("not-migrated");
        expect(
          String(isObject(dataOf(status.envelope).shard) ? dataOf(status.envelope).shard.next : ""),
        ).toContain("state service migrate");

        const install = await runJson(ws, ["install", "status"]);
        expect(install.run.exitCode, `${install.run.stdout}\n${install.run.stderr}`).toBe(0);
        const installShard = dataOf(install.envelope).shard;
        expect(isObject(installShard) ? installShard.state : undefined).toBe("not-migrated");
        expect(String(isObject(installShard) ? installShard.next : "")).toContain(
          "state service migrate",
        );

        const doctor = await runProductionDoctor(ws);
        expect(doctor.state.verdict).toBe("fail");
        expect(doctor.state.detail).toContain("service running");
        expect(doctor.state.detail).toContain("shard not-migrated");
        expect((doctor.state.fixHint ?? "").toLowerCase()).toContain("state service migrate");
        expect(doctor.state.evidence.reasons).toContain("observed");
        for (const reason of doctor.state.evidence.reasons) {
          expect(DOCTOR_EVIDENCE_REASONS as readonly string[]).toContain(reason);
        }

        const read = queryService(ws, {
          operation: "readRecords",
          readRecords: { atSeq: records.length },
        });
        const served = isObject(read?.body) ? read.body.records : undefined;
        expect(Array.isArray(served) && served.length > 0).toBe(true);
      } finally {
        await service.stop();
      }

      const repaired = await runJson(ws, ["state", "service", "migrate"]);
      expect(repaired.run.exitCode, `${repaired.run.stdout}\n${repaired.run.stderr}`).toBe(0);
      expect(existsSync(backupPath)).toBe(true);
      expect(readFileSync(backupPath, "utf8")).toBe(seeded.text);
      const statusAfter = await runJson(ws, ["state", "service", "status"]);
      expect(
        isObject(dataOf(statusAfter.envelope).shard)
          ? dataOf(statusAfter.envelope).shard.state
          : undefined,
      ).toBe("migrated");
      expectMarkerBackup(ws, digest, records.length, Buffer.byteLength(seeded.text));
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 security — lock scope ownership, start-time identity and stop outcome", () => {
  test("foreign and scope-less live holders are refused state.lock.busy naming pid, build and remedy with no signal, no spawn and the daemon lock released", async () => {
    const cases = [
      { label: "foreign-same-build", buildId: DAEMON_BUILD_ID, scope: "foreign" as const },
      { label: "foreign-different-build", buildId: "other-build", scope: "foreign" as const },
      { label: "unknown-no-scope", buildId: DAEMON_BUILD_ID, scope: "none" as const },
    ];
    for (const entry of cases) {
      const ws = makeWorkspace(`lock-${entry.label}`);
      try {
        seedLedger(ws, [queueEntryRecord(1)]);
        const trap = spawnSilentProcess(ws);
        if (trap.pid === undefined) throw new Error("fixture: holder process spawn failed");
        const scope =
          entry.scope === "foreign"
            ? daemonScopeDigest(join(ws.base, "other-project-root"))
            : undefined;
        writeLockRecord(ws, {
          token: `holder-${entry.label}`,
          pid: trap.pid,
          processStartMs: processStartMsOf(trap.pid),
          buildId: entry.buildId,
          ...(scope === undefined ? {} : { scope }),
        });
        const lockBefore = readFileSync(lockPathOf(ws));
        const startedAt = Date.now();
        const started = await daemonStart(ws, { timeoutMs: 15_000 });
        const elapsedMs = Date.now() - startedAt;
        expect(started.exitCode, `${started.stdout}\n${started.stderr}`).not.toBe(0);
        expect(errorOf(started.envelope ?? {}).code).toBe("state.lock.busy");
        const output = `${started.stdout}\n${started.stderr}`;
        const lower = output.toLowerCase();
        expect(output).toContain(String(trap.pid));
        expect(output).toContain(entry.buildId);
        expect(lower).toContain("retry");
        expect(lower).toContain("state service stop");
        if (scope !== undefined) {
          expect(lower).toMatch(/another|different|identify/);
        }
        expect(elapsedMs).toBeLessThan(4_500);
        expect(isAlive(trap.pid)).toBe(true);
        expect(readFileSync(lockPathOf(ws)).equals(lockBefore)).toBe(true);
        expect(existsSync(daemonLockPathOf(ws))).toBe(false);
      } finally {
        ws.dispose();
      }
    }
  }, 30_000);

  test("a reused pid with a different processStartMs is stale: composition takes the file path with the warning, stop is a noop without a signal and the next acquire replaces the record", async () => {
    const ws = makeWorkspace("lock-reused-pid");
    try {
      seedLedger(ws, [queueEntryRecord(1)]);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const trap = spawnSilentProcess(ws);
      if (trap.pid === undefined) throw new Error("fixture: holder process spawn failed");
      const actualStart = processStartMsOf(trap.pid);
      const staleRecord = {
        token: "reused-pid-lock",
        pid: trap.pid,
        processStartMs: actualStart + 456_789,
        buildId: DAEMON_BUILD_ID,
        scope: daemonScopeDigest(ws.stateRoot),
      };
      writeLockRecord(ws, staleRecord);
      const lockBefore = readFileSync(lockPathOf(ws));

      const exchangeCount = { value: 0 };
      const offlineCalled = { value: false };
      const decision = composeDecisionFor(ws, { exchangeCount, offlineCalled });
      expect(decision.decision).toEqual({ kind: "file", warning: ABSENT_SERVICE_WARNING });
      expect(exchangeCount.value).toBe(0);
      expect(offlineCalled.value).toBe(true);

      const listCli = await runJson(ws, ["queue", "list"]);
      expect(listCli.run.exitCode, `${listCli.run.stdout}\n${listCli.run.stderr}`).toBe(0);
      expect(`${listCli.run.stdout}\n${listCli.run.stderr}`).not.toContain(
        "state.service.unavailable",
      );

      const stopJson = await runJson(ws, ["state", "service", "stop"]);
      expect(stopJson.run.exitCode, `${stopJson.run.stdout}\n${stopJson.run.stderr}`).toBe(0);
      expect(dataOf(stopJson.envelope).result).toBe("noop");
      expect(isAlive(trap.pid)).toBe(true);
      expect(readFileSync(lockPathOf(ws)).equals(lockBefore)).toBe(true);

      const directService = await startForegroundServiceWithReady(ws);
      try {
        expect(directService.lock.pid).not.toBe(trap.pid);
        expect(directService.lock.token).not.toBe(staleRecord.token);
        expect(directService.lock.buildId).toBe(DAEMON_BUILD_ID);
        expect((directService.lock as LockRecordView).scope).toBe(daemonScopeDigest(ws.stateRoot));
        expect(directService.lock.processStartMs).toBe(processStartMsOf(directService.lock.pid));
        expect(isAlive(trap.pid)).toBe(true);
      } finally {
        await directService.stop();
      }
      await waitUntil(
        () => (existsSync(lockPathOf(ws)) ? undefined : true),
        5_000,
        "the replaced service lock release",
      );

      writeLockRecord(ws, staleRecord);
      const started = await daemonStart(ws, { timeoutMs: 15_000 });
      ws.trackPid(daemonStartPid(started) ?? 0);
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
      const afterStart = readLockFile(ws.hostRoot);
      expect(afterStart).toBeDefined();
      if (afterStart === undefined) throw new Error("fixture: live lock missing after start");
      expect(afterStart.pid).not.toBe(trap.pid);
      expect(afterStart.token).not.toBe(staleRecord.token);
      expect(afterStart.buildId).toBe(DAEMON_BUILD_ID);
      expect((afterStart as LockRecordView).scope).toBe(daemonScopeDigest(ws.stateRoot));
      expect(afterStart.processStartMs).toBe(processStartMsOf(afterStart.pid));
      expect(isAlive(trap.pid)).toBe(true);
      const records = socketRecords(ws);
      expect(records.some((record) => record.kind === "daemon.instance")).toBe(true);
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);

  test("silent own-root daemon verbs refuse state.service.unavailable naming the holder pid, build, served root and remedy rather than a bare recovery failure", async () => {
    const ws = makeWorkspace("lock-silent-verbs");
    try {
      seedLedger(ws, [queueEntryRecord(1), queueEntryRecord(2)]);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const silent = spawnSilentProcess(ws);
      if (silent.pid === undefined) throw new Error("fixture: silent holder spawn failed");
      writeLockRecord(ws, {
        token: "silent-own",
        pid: silent.pid,
        processStartMs: processStartMsOf(silent.pid),
        buildId: DAEMON_BUILD_ID,
        scope: daemonScopeDigest(ws.stateRoot),
      });
      const lockBefore = readFileSync(lockPathOf(ws));

      for (const argv of [
        ["daemon", "status"],
        ["daemon", "stop", "--mode", "drain"],
      ] as const) {
        const result = await runJson(ws, argv, { timeoutMs: 15_000 });
        expect(result.run.exitCode, `${result.run.stdout}\n${result.run.stderr}`).not.toBe(0);
        expect(errorOf(result.envelope).code).toBe("state.service.unavailable");
        const output = `${result.run.stdout}\n${result.run.stderr}`;
        expect(output).toContain(String(silent.pid));
        expect(output).toContain(DAEMON_BUILD_ID);
        expect(output.toLowerCase()).toContain("this root");
        expect(output.toLowerCase()).toContain("state service stop");
        expect(output.toLowerCase()).toContain("retry");
        expect(output).not.toContain("daemon.state-recovery-failed");
        expect(isAlive(silent.pid)).toBe(true);
        expect(readFileSync(lockPathOf(ws)).equals(lockBefore)).toBe(true);
        expect(existsSync(daemonLockPathOf(ws))).toBe(false);
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a capability-gap service edge reads the live holder as unidentified: stop answers noop naming the pid and manual remedy without signalling", async () => {
    const ws = makeWorkspace("lock-capability-gap");
    try {
      seedLedger(ws, [queueEntryRecord(1)]);
      const trap = spawnSilentProcess(ws);
      if (trap.pid === undefined) throw new Error("fixture: holder process spawn failed");
      writeLockRecord(ws, {
        token: "capability-gap",
        pid: trap.pid,
        processStartMs: processStartMsOf(trap.pid),
        buildId: DAEMON_BUILD_ID,
        scope: daemonScopeDigest(ws.stateRoot),
      });
      const lockBefore = readFileSync(lockPathOf(ws));
      const signalCalls: { readonly pid: number; readonly signal: string }[] = [];
      const harness = buildCountingRuntime(ws, {
        edgeTransform: (edge) => {
          const copy = { ...(edge as unknown as Record<string, unknown>) };
          delete copy.processStartTimeMs;
          return {
            ...(copy as unknown as StateServiceEdgePort),
            signalProcess: (pid, signal) => {
              signalCalls.push({ pid, signal });
              return true;
            },
          };
        },
      });
      const stop = await harness.runtime.stop();
      expect("data" in stop, JSON.stringify(stop)).toBe(true);
      if (!("data" in stop)) throw new Error("stop did not answer a data envelope");
      expect(stop.data.result).toBe("noop");
      const text = JSON.stringify(stop).toLowerCase();
      expect(text).toContain(String(trap.pid));
      expect(text).toMatch(/confirm|host process tools|stop it by/);
      expect(text).toMatch(/state-service\.lock|state service lock/);
      expect(text).not.toMatch(/state service stop/);
      expect(signalCalls).toHaveLength(0);
      expect(isAlive(trap.pid)).toBe(true);
      expect(readFileSync(lockPathOf(ws)).equals(lockBefore)).toBe(true);
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a genuine identified holder receives one SIGTERM and state service stop reports stopped with lock release", async () => {
    const ws = makeWorkspace("lock-genuine-stop");
    try {
      seedLedger(ws, [queueEntryRecord(1)]);
      const service = await startProductionService(ws);
      const liveLock = readLockFile(ws.hostRoot);
      if (liveLock === undefined) throw new Error("fixture: live service lock missing");
      const stop = await runJson(ws, ["state", "service", "stop"]);
      expect(stop.run.exitCode, `${stop.run.stdout}\n${stop.run.stderr}`).toBe(0);
      const stopData = dataOf(stop.envelope);
      expect(stopData.result).toBe("stopped");
      expect(Number(stopData.pid)).toBe(liveLock.pid);
      const exited = await waitForProcessExit(service.exited, 8_000);
      expect(exited).toBe(true);
      expect(existsSync(lockPathOf(ws))).toBe(false);
      const secondStop = await runJson(ws, ["state", "service", "stop"]);
      expect(secondStop.run.exitCode, `${secondStop.run.stdout}\n${secondStop.run.stderr}`).toBe(0);
      expect(dataOf(secondStop.envelope).result).toBe("noop");
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);
  test("an own-root same-build live holder is adopted with its existing pid and token, and the live lock carries the own scope and process start time", async () => {
    const ws = makeWorkspace("lock-adopt");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(ws, records);
      const service = await startProductionService(ws);
      try {
        const adoptedLock = readLockFile(ws.hostRoot);
        expect(adoptedLock).toBeDefined();
        if (adoptedLock === undefined) throw new Error("fixture: live lock missing");
        expect(adoptedLock.buildId).toBe(DAEMON_BUILD_ID);
        expect(adoptedLock.scope).toBe(daemonScopeDigest(ws.stateRoot));
        expect(adoptedLock.processStartMs).toBe(processStartMsOf(adoptedLock.pid));

        const started = await daemonStart(ws);
        ws.trackPid(daemonStartPid(started) ?? 0);
        expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
        const after = readLockFile(ws.hostRoot);
        expect(after?.pid).toBe(adoptedLock.pid);
        expect(after?.token).toBe(adoptedLock.token);
        expect(after?.buildId).toBe(DAEMON_BUILD_ID);
        expect(after?.scope).toBe(daemonScopeDigest(ws.stateRoot));
        expect(after?.processStartMs).toBe(processStartMsOf(adoptedLock.pid));
      } finally {
        await service.stop();
      }
    } finally {
      const daemonPid = readDaemonLockPid(ws.stateRoot);
      if (daemonPid !== undefined) killPid(daemonPid);
      ws.dispose();
    }
  }, 30_000);

  test("a daemon stop whose SIGTERM does not release the own-root lock reports a bounded stop failure without escalation or killing the holder", async () => {
    const ws = makeWorkspace("stop-unreleased");
    try {
      seedLedger(ws, [queueEntryRecord(1), queueEntryRecord(2)]);
      const child = spawn(process.execPath, [BIN, "--json", "daemon", "start", "--foreground"], {
        cwd: ws.repo,
        env: ws.environment,
        stdio: ["ignore", "pipe", "pipe"],
      });
      ws.trackChild(child);
      if (child.pid === undefined) throw new Error("fixture: foreground daemon spawn failed");
      ws.trackPid(child.pid);
      let stdout = "";
      let stderr = "";
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        stdout += chunk;
      });
      child.stderr?.on("data", (chunk: string) => {
        stderr += chunk;
      });
      const exited = new Promise<{ readonly code: number | null; readonly signal: string | null }>(
        (resolve) => {
          child.on("close", (code, signal) => {
            resolve({ code, signal });
          });
        },
      );

      await waitForServiceReady(ws, 10_000);
      await waitUntil(
        () => (readDaemonLockPid(ws.stateRoot) === undefined ? undefined : true),
        10_000,
        "the foreground daemon lock",
      );
      const liveLock = readLockFile(ws.hostRoot);
      if (liveLock === undefined) throw new Error("fixture: live lock missing");

      const trap = spawnSilentProcess(ws, { ignoreTerm: true });
      if (trap.pid === undefined) throw new Error("fixture: trap process spawn failed");
      await sleep(100);
      writeLockRecord(ws, {
        token: liveLock.token,
        pid: trap.pid,
        processStartMs: processStartMsOf(trap.pid),
        buildId: liveLock.buildId,
        scope: daemonScopeDigest(ws.stateRoot),
        acquiredAtMs: liveLock.acquiredAtMs,
      });

      const stopAt = Date.now();
      killPid(child.pid, "SIGINT");
      const exitInfo = await Promise.race([
        exited,
        sleep(15_000).then(() => {
          throw new Error("timed out waiting for the foreground daemon stop outcome");
        }),
      ]);
      const elapsedMs = Date.now() - stopAt;
      const output = `${stdout}\n${stderr}`;
      const lower = output.toLowerCase();
      expect(elapsedMs).toBeGreaterThanOrEqual(4_500);
      expect(elapsedMs).toBeLessThan(9_000);
      expect(isAlive(trap.pid)).toBe(true);
      expect(output).toContain(String(trap.pid));
      expect(lower).toMatch(/did not release|stop fail|lock/);
      expect(lower).toMatch(/state service stop|retry/);
      expect(exitInfo.code === 0 && exitInfo.signal === null).toBe(false);
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGKILL");
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07 security/data — foreign-root arbitration, per-root running and two-root lifecycle", () => {
  test("a second project root under the same host root takes the file path behind the absent-service warning with zero socket frames while the first root is served and untouched", async () => {
    const shared = makeSharedHostWorkspace("two-root");
    try {
      const wsA = shared.wsA;
      const wsB = shared.wsB;
      const recordsA = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      seedLedger(wsA, recordsA);
      const service = await startProductionService(wsA);
      try {
        const readyA = await waitForServiceReady(wsA, 3_000);
        expect((readyA.lock as LockRecordView).scope).toBe(daemonScopeDigest(wsA.stateRoot));
        const lockABefore = readFileSync(lockPathOf(wsA));
        const servicePid = readyA.lock.pid;

        const migratedB = await runJson(wsB, ["state", "service", "migrate"]);
        expect(migratedB.run.exitCode, `${migratedB.run.stdout}\n${migratedB.run.stderr}`).toBe(0);

        const exchangeCountB = { value: 0 };
        const offlineCalledB = { value: false };
        const decisionB = composeDecisionFor(wsB, {
          exchangeCount: exchangeCountB,
          offlineCalled: offlineCalledB,
        });
        expect(decisionB.decision).toEqual({ kind: "file", warning: ABSENT_SERVICE_WARNING });
        expect(exchangeCountB.value).toBe(0);
        expect(offlineCalledB.value).toBe(true);

        const bRead = await runJson(wsB, ["queue", "list"]);
        expect(bRead.run.exitCode, `${bRead.run.stdout}\n${bRead.run.stderr}`).toBe(0);
        expect(`${bRead.run.stdout}\n${bRead.run.stderr}`).not.toContain(
          "state.service.unavailable",
        );

        const ledgerBBefore = existsSync(ledgerPathOf(wsB))
          ? readFileSync(ledgerPathOf(wsB), "utf8")
          : "";
        const bAppend = await runJson(wsB, ["queue", "add", "GH-900"]);
        expect(bAppend.run.exitCode, `${bAppend.run.stdout}\n${bAppend.run.stderr}`).toBe(0);
        expect(bAppend.run.stderr).toContain(ABSENT_SERVICE_WARNING);
        expect(`${bAppend.run.stdout}\n${bAppend.run.stderr}`).not.toContain(
          "state.service.unavailable",
        );
        const ledgerBAfter = readFileSync(ledgerPathOf(wsB), "utf8");
        expect(ledgerBAfter.length).toBeGreaterThan(ledgerBBefore.length);
        expect(ledgerBAfter).toContain("GH-900");

        const aRead = await runJson(wsA, ["queue", "list"]);
        expect(aRead.run.exitCode, `${aRead.run.stdout}\n${aRead.run.stderr}`).toBe(0);
        expect(aRead.run.stderr).not.toContain(ABSENT_SERVICE_WARNING);

        const bStatus = await runJson(wsB, ["state", "service", "status"]);
        expect(bStatus.run.exitCode, `${bStatus.run.stdout}\n${bStatus.run.stderr}`).toBe(0);
        const bStatusData = dataOf(bStatus.envelope);
        expect(bStatusData.running).toBe(false);
        expect(bStatusData.pid).toBeUndefined();
        expect(isObject(bStatusData.service) ? bStatusData.service.state : undefined).toBe(
          "not-running",
        );
        expect(isObject(bStatusData.shard) ? bStatusData.shard.state : undefined).toBe("migrated");

        const bInstall = await runJson(wsB, ["install", "status"]);
        expect(bInstall.run.exitCode, `${bInstall.run.stdout}\n${bInstall.run.stderr}`).toBe(0);
        const bInstallData = dataOf(bInstall.envelope);
        expect(isObject(bInstallData.service) ? bInstallData.service.state : undefined).toBe(
          "not-running",
        );
        expect(
          isObject(bInstallData.service) ? bInstallData.service.pid : "absent",
        ).toBeUndefined();
        expect(isObject(bInstallData.shard) ? bInstallData.shard.state : undefined).toBe(
          "migrated",
        );

        const bDoctor = await runProductionDoctor(wsB);
        expect(bDoctor.state.verdict).toBe("fail");
        expect(bDoctor.state.detail).toContain("service not-running");
        expect(bDoctor.state.detail).toContain("shard migrated");
        expect((bDoctor.state.fixHint ?? "").toLowerCase()).toMatch(/state service start|daemon/u);
        expect(bDoctor.state.evidence.reasons).toContain("observed");
        for (const reason of bDoctor.state.evidence.reasons) {
          expect(DOCTOR_EVIDENCE_REASONS as readonly string[]).toContain(reason);
        }

        const bDaemon = await daemonStart(wsB);
        wsB.trackPid(daemonStartPid(bDaemon) ?? 0);
        expect(bDaemon.exitCode, `${bDaemon.stdout}\n${bDaemon.stderr}`).not.toBe(0);
        expect(errorOf(bDaemon.envelope ?? {}).code).toBe("state.lock.busy");
        const bDaemonOutput = `${bDaemon.stdout}\n${bDaemon.stderr}`;
        expect(bDaemonOutput).toContain(String(servicePid));
        expect(bDaemonOutput.toLowerCase()).toContain("retry");
        expect(bDaemonOutput.toLowerCase()).toContain("state service stop");
        expect(isAlive(servicePid)).toBe(true);
        expect(readFileSync(lockPathOf(wsA)).equals(lockABefore)).toBe(true);
        expect(existsSync(daemonLockPathOf(wsB))).toBe(false);
      } finally {
        await service.stop();
      }
    } finally {
      shared.dispose();
    }
  }, 30_000);

  test("silent-lock arbitration: own-root unreachable stays refused state.service.unavailable, foreign scope lets the second root use the file path with zero frames, root-unknown stays refused and --no-service keeps the disabled wording", async () => {
    const shared = makeSharedHostWorkspace("scope-arbitration");
    try {
      const wsA = shared.wsA;
      const wsB = shared.wsB;
      seedLedger(wsA, [queueEntryRecord(1)]);
      seedLedger(wsB, [queueEntryRecord(1)]);
      const trap = spawnSilentProcess(wsA);
      if (trap.pid === undefined) throw new Error("fixture: silent holder spawn failed");
      const ownDigest = daemonScopeDigest(wsA.stateRoot);

      writeLockRecord(wsA, {
        token: "own-silent",
        pid: trap.pid,
        processStartMs: processStartMsOf(trap.pid),
        buildId: DAEMON_BUILD_ID,
        scope: ownDigest,
      });
      const ownExchange = { value: 0 };
      const ownOffline = { value: false };
      const ownDecision = composeDecisionFor(wsA, {
        exchangeCount: ownExchange,
        offlineCalled: ownOffline,
      });
      expect(ownDecision.decision).toEqual({
        kind: "unavailable",
        code: "state.service.unavailable",
      });
      const ownCli = await runJson(wsA, ["queue", "list"]);
      expect(ownCli.run.exitCode, `${ownCli.run.stdout}\n${ownCli.run.stderr}`).not.toBe(0);
      expect(errorOf(ownCli.envelope ?? {}).code).toBe("state.service.unavailable");

      const foreignExchange = { value: 0 };
      const foreignOffline = { value: false };
      const foreignDecision = composeDecisionFor(wsB, {
        exchangeCount: foreignExchange,
        offlineCalled: foreignOffline,
      });
      expect(foreignDecision.decision).toEqual({ kind: "file", warning: ABSENT_SERVICE_WARNING });
      expect(foreignExchange.value).toBe(0);
      expect(foreignOffline.value).toBe(true);
      const foreignCli = await runJson(wsB, ["queue", "list"]);
      expect(foreignCli.run.exitCode, `${foreignCli.run.stdout}\n${foreignCli.run.stderr}`).toBe(0);
      expect(`${foreignCli.run.stdout}\n${foreignCli.run.stderr}`).not.toContain(
        "state.service.unavailable",
      );
      const stillRefused = await runJson(wsA, ["queue", "list"]);
      expect(errorOf(stillRefused.envelope ?? {}).code).toBe("state.service.unavailable");

      writeLockRecord(wsA, {
        token: "unknown-silent",
        pid: trap.pid,
        processStartMs: processStartMsOf(trap.pid),
        buildId: DAEMON_BUILD_ID,
      });
      const unknownExchange = { value: 0 };
      const unknownOffline = { value: false };
      const unknownDecision = composeDecisionFor(wsB, {
        exchangeCount: unknownExchange,
        offlineCalled: unknownOffline,
      });
      expect(unknownDecision.decision).toEqual({
        kind: "unavailable",
        code: "state.service.unavailable",
      });
      const unknownCli = await runJson(wsB, ["queue", "list"]);
      expect(
        unknownCli.run.exitCode,
        `${unknownCli.run.stdout}\n${unknownCli.run.stderr}`,
      ).not.toBe(0);
      expect(errorOf(unknownCli.envelope ?? {}).code).toBe("state.service.unavailable");

      rmSync(lockPathOf(wsA), { force: true });
      const absentExchange = { value: 0 };
      const absentOffline = { value: false };
      const absentDecision = composeDecisionFor(wsB, {
        exchangeCount: absentExchange,
        offlineCalled: absentOffline,
      });
      expect(absentDecision.decision).toEqual({ kind: "file", warning: ABSENT_SERVICE_WARNING });
      expect(absentExchange.value).toBe(0);
      expect(absentOffline.value).toBe(true);
      const absentCli = await runJson(wsB, ["queue", "list"]);
      expect(absentCli.run.exitCode, `${absentCli.run.stdout}\n${absentCli.run.stderr}`).toBe(0);

      const disabledExchange = { value: 0 };
      const disabledOffline = { value: false };
      const disabledDecision = composeDecisionFor(wsB, {
        noService: true,
        exchangeCount: disabledExchange,
        offlineCalled: disabledOffline,
      });
      expect(disabledDecision.decision).toEqual({
        kind: "file",
        warning: DISABLED_SERVICE_WARNING,
      });
      expect(disabledExchange.value).toBe(0);
      expect(disabledOffline.value).toBe(true);
    } finally {
      shared.dispose();
    }
  }, 30_000);
});

describe("AC-07/AC-09 security/data — round-two daemon store binding and PATH-free compiled transport", () => {
  test("a unit-shaped daemon start with no bun or node on PATH ensures before its first record and writes through the bound service socket", async () => {
    const ws = makeWorkspace("unit-start-bound");
    try {
      writeDaemonConfig(ws, { heartbeatIntervalMs: 1_000, lockStalenessMs: 30_000 });
      const records = [1, 2, 3].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const digest = sourceDigestOf(seeded.text);
      const runtimePath = renamedRuntimePath(ws);
      const orderWrapper = writeOrderRecordingWrapper(ws, runtimePath, "unit-order-entry");
      const emptyBin = join(ws.base, "empty-bin");
      mkdirSync(emptyBin, { recursive: true, mode: 0o755 });
      const proc = spawnTrackedProcess(
        ws,
        runtimePath,
        [orderWrapper.path, "--json", "daemon", "start", "--foreground"],
        { environment: { PATH: emptyBin } },
      );
      try {
        let ready: Awaited<ReturnType<typeof waitForServiceReady>>;
        try {
          ready = await waitForServiceReady(ws, 12_000);
        } catch (error) {
          throw new Error(
            `${String(error)}\nprocess output:\n${proc.output()}\norder exists: ${String(existsSync(orderWrapper.logPath))}\nledger: ${existsSync(ledgerPathOf(ws)) ? readFileSync(ledgerPathOf(ws), "utf8").slice(0, 500) : "absent"}`,
          );
        }
        expect(ready.lock.buildId).toBe(DAEMON_BUILD_ID);
        expect((ready.lock as LockRecordView).scope).toBe(daemonScopeDigest(ws.stateRoot));
        const order = await waitUntil(
          () => {
            if (!existsSync(orderWrapper.logPath)) return undefined;
            const parsed: unknown = JSON.parse(readFileSync(orderWrapper.logPath, "utf8"));
            return isObject(parsed) ? parsed : undefined;
          },
          10_000,
          "the service-start order log",
        );
        expect(order.daemonLockExists).toBe(true);
        expect(order.ledgerHasDaemonInstance).toBe(false);
        expect(Number(order.ledgerBytes)).toBe(Buffer.byteLength(seeded.text));

        await waitUntil(
          () => (latestHeartbeatOrdinal(ws) >= 2 ? true : undefined),
          10_000,
          "a second daemon heartbeat in the ledger",
        );
        expectMarkerBackup(ws, digest, records.length, Buffer.byteLength(seeded.text));
        const backupBytes = readFileSync(backupPathOf(ws, digest));
        expect(backupBytes.equals(Buffer.from(seeded.text))).toBe(true);

        const second = composeInProcess(ws);
        expect(second.decision).toEqual({ kind: "service" });
        const secondRead = second.store.readRecords();
        expect(secondRead.ok, JSON.stringify(secondRead)).toBe(true);
        if (!secondRead.ok) throw new Error("second composition socket read failed");
        const socketLatestOrdinal = secondRead.value.records.reduce((max, record) => {
          if (record.kind !== "daemon.heartbeat" || !isObject(record.payload)) return max;
          const ordinal = Number(record.payload.ordinal);
          return Number.isInteger(ordinal) && ordinal > max ? ordinal : max;
        }, 0);
        expect(socketLatestOrdinal).toBeGreaterThanOrEqual(2);
        expect(secondRead.value.records.some((record) => record.kind === "daemon.instance")).toBe(
          true,
        );

        let latestOffset = { offset: -1, size: -1 };
        for (let attempt = 0; attempt < 40; attempt += 1) {
          const statusReply = queryService(ws, { operation: "status" });
          const body = isObject(statusReply?.body) ? statusReply.body : undefined;
          latestOffset = {
            offset: Number(body?.byteOffset ?? -1),
            size: statSync(ledgerPathOf(ws)).size,
          };
          if (
            latestOffset.offset === latestOffset.size &&
            latestOffset.offset > Buffer.byteLength(seeded.text)
          ) {
            break;
          }
          await sleep(50);
        }
        expect(latestOffset.offset).toBe(latestOffset.size);
        expect(latestOffset.offset).toBeGreaterThan(Buffer.byteLength(seeded.text));

        const fence = second.store.acquireFence("unit-second-writer");
        expect(fence.ok, JSON.stringify(fence)).toBe(true);
        if (!fence.ok) throw new Error("second composition fence failed");
        const appended = second.store.append(fence.value.handle, {
          kind: "queue.entry",
          recordKey: "queue.entries:GH-1700",
          payload: queueEntryPayloadAt("GH-1700", 77),
        });
        expect(appended.ok, JSON.stringify(appended)).toBe(true);

        const third = composeInProcess(ws);
        expect(third.decision).toEqual({ kind: "service" });
        const thirdRead = third.store.readRecords();
        expect(thirdRead.ok, JSON.stringify(thirdRead)).toBe(true);
        if (!thirdRead.ok) throw new Error("third composition socket read failed");
        expect(
          thirdRead.value.records.some(
            (record) => record.kind === "queue.entry" && record.key === "queue.entries:GH-1700",
          ),
        ).toBe(true);
        const thirdFence = third.store.acquireFence("unit-third-writer");
        expect(thirdFence.ok, JSON.stringify(thirdFence)).toBe(true);
        if (!thirdFence.ok) throw new Error("third composition fence failed");
        const thirdWrite = third.store.append(thirdFence.value.handle, {
          kind: "queue.entry",
          recordKey: "queue.entries:GH-1701",
          payload: queueEntryPayloadAt("GH-1701", 78),
        });
        expect(thirdWrite.ok, JSON.stringify(thirdWrite)).toBe(true);
      } finally {
        if (proc.child.pid !== undefined && isAlive(proc.child.pid)) {
          killPid(proc.child.pid, "SIGINT");
        }
        await Promise.race([proc.exited, sleep(5_000)]);
        if (proc.child.pid !== undefined && isAlive(proc.child.pid)) {
          killPid(proc.child.pid, "SIGKILL");
        }
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);

  test("a failed ensure from a unit-shaped daemon start under foreign and silent own-root holders writes nothing and returns the lifecycle refusal", async () => {
    const cases = [
      { label: "foreign", scope: "foreign" as const },
      { label: "silent-own", scope: "own" as const },
    ];
    for (const entry of cases) {
      const ws = makeWorkspace(`unit-failed-${entry.label}`);
      try {
        writeDaemonConfig(ws, { heartbeatIntervalMs: 1_000, lockStalenessMs: 30_000 });
        seedLedger(ws, [queueEntryRecord(1), queueEntryRecord(2)]);
        const migrated = await runJson(ws, ["state", "service", "migrate"]);
        expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
        const trap = spawnSilentProcess(ws);
        if (trap.pid === undefined) throw new Error("fixture: holder process spawn failed");
        const scope =
          entry.scope === "foreign"
            ? daemonScopeDigest(join(ws.base, "foreign-project-root"))
            : daemonScopeDigest(ws.stateRoot);
        writeLockRecord(ws, {
          token: `failed-ensure-${entry.label}`,
          pid: trap.pid,
          processStartMs: processStartMsOf(trap.pid),
          buildId: DAEMON_BUILD_ID,
          scope,
        });
        const ledgerBefore = readFileSync(ledgerPathOf(ws));
        const lockBefore = readFileSync(lockPathOf(ws));
        const treeBefore = snapshotTree(ws.stateRoot);
        const runtimePath = renamedRuntimePath(ws);
        const wrapper = writeEntryWrapper(ws, runtimePath, `failed-entry-${entry.label}`);
        const emptyBin = join(ws.base, "empty-bin");
        mkdirSync(emptyBin, { recursive: true, mode: 0o755 });

        const startedAt = Date.now();
        const started = await runEntryProcess(
          ws,
          wrapper,
          ["--json", "daemon", "start", "--foreground"],
          { runtime: runtimePath, timeoutMs: 15_000, environment: { PATH: emptyBin } },
        );
        const elapsedMs = Date.now() - startedAt;
        expect(started.exitCode, `${started.stdout}\n${started.stderr}`).not.toBe(0);
        expect(errorOf(started.envelope ?? {}).code).toBe(
          entry.scope === "foreign" ? "state.lock.busy" : "state.service.unavailable",
        );
        const output = `${started.stdout}\n${started.stderr}`;
        expect(output).toContain(String(trap.pid));
        expect(output).toContain(DAEMON_BUILD_ID);
        expect(output.toLowerCase()).toContain("state service stop");
        expect(output.toLowerCase()).toContain("retry");
        expect(output).not.toContain("daemon.state-recovery-failed");
        if (entry.scope === "foreign") {
          expect(output.toLowerCase()).toMatch(/another project root|another root/);
        } else {
          expect(elapsedMs).toBeGreaterThanOrEqual(4_500);
        }
        expect(isAlive(trap.pid)).toBe(true);
        expect(readFileSync(lockPathOf(ws)).equals(lockBefore)).toBe(true);
        expect(existsSync(daemonLockPathOf(ws))).toBe(false);
        expect(existsSync(join(ws.stateRoot, "daemon.sock"))).toBe(false);
        expect(readFileSync(ledgerPathOf(ws)).equals(ledgerBefore)).toBe(true);
        expect(
          ledgerRecordsOf(ws).filter((record) => record.kind === "daemon.instance"),
        ).toHaveLength(0);
        expect(snapshotTree(ws.stateRoot)).toBe(treeBefore);
      } finally {
        ws.dispose();
      }
    }
  }, 30_000);

  test("a daemon runtime composed without the lifecycle port stays on the file path and touches no state service artifact", async () => {
    const harness = createMountHarness({ label: "no-lifecycle-port" });
    try {
      const runtime = createDaemonCommandRuntime(mountComposition(harness, { pid: process.pid }));
      const started = await runtime.start({ foreground: true });
      expect("data" in started, JSON.stringify(started)).toBe(true);
      const ledgerPath = join(harness.stateDirectory, "ledger.default.jsonl");
      expect(existsSync(ledgerPath)).toBe(true);
      const ledgerText = readFileSync(ledgerPath, "utf8");
      expect(ledgerText).toContain("daemon.instance");
      expect(existsSync(join(harness.stateDirectory, "state-service.lock"))).toBe(false);
      expect(existsSync(join(harness.stateDirectory, "state-service.sock"))).toBe(false);
      expect(harness.processPort.spawns).toHaveLength(0);
      await runtime.stop({ mode: "immediate" });
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a concurrent second daemon start reports daemon.already-running and spawns or writes nothing while the first daemon is live", async () => {
    const ws = makeWorkspace("concurrent-start");
    try {
      writeDaemonConfig(ws, { heartbeatIntervalMs: 30_000, lockStalenessMs: 30_000 });
      seedLedger(ws, [queueEntryRecord(1)]);
      const first = await daemonStart(ws, { timeoutMs: 20_000 });
      const firstPid = daemonStartPid(first);
      ws.trackPid(firstPid ?? 0);
      expect(first.exitCode, `${first.stdout}\n${first.stderr}`).toBe(0);
      expect(firstPid).toBeDefined();
      await waitUntil(
        () => {
          const records = ledgerRecordsOf(ws);
          const instance = records.filter((record) => record.kind === "daemon.instance").at(-1);
          const beat = records.filter((record) => record.kind === "daemon.heartbeat").at(-1);
          if (!isObject(instance?.payload) || !isObject(beat?.payload)) return undefined;
          return instance.payload.instanceId === beat.payload.instanceId &&
            instance.payload.operation === "acquired"
            ? true
            : undefined;
        },
        10_000,
        "the first daemon acquisition and first heartbeat",
      );
      await sleep(100);
      const serviceLockBefore = readFileSync(lockPathOf(ws));
      const ledgerBefore = readFileSync(ledgerPathOf(ws));
      const daemonLockBefore = readFileSync(daemonLockPathOf(ws));
      const instancesBefore = ledgerRecordsOf(ws).filter(
        (record) => record.kind === "daemon.instance",
      ).length;

      const second = await daemonStart(ws, { timeoutMs: 15_000 });
      expect(second.exitCode, `${second.stdout}\n${second.stderr}`).not.toBe(0);
      expect(errorOf(second.envelope ?? {}).code, `${second.stdout}\n${second.stderr}`).toBe(
        "daemon.already-running",
      );
      const secondPid = daemonStartPid(second);
      if (secondPid !== undefined) ws.trackPid(secondPid);
      expect(readFileSync(lockPathOf(ws)).equals(serviceLockBefore)).toBe(true);
      expect(readFileSync(ledgerPathOf(ws)).equals(ledgerBefore)).toBe(true);
      expect(readFileSync(daemonLockPathOf(ws)).equals(daemonLockBefore)).toBe(true);
      expect(
        ledgerRecordsOf(ws).filter((record) => record.kind === "daemon.instance"),
      ).toHaveLength(instancesBefore);
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 30_000);

  test("PATH-free compiled-binary regular transport serves queue list and restarts a crashed daemon under stripped PATH", async () => {
    const ws = makeWorkspace("compiled-path-free");
    try {
      writeDaemonConfig(ws, { heartbeatIntervalMs: 250, lockStalenessMs: 3_000 });
      seedLedger(ws, [queueEntryRecord(1), queueEntryRecord(2)]);
      const artifact = compileArtifact({
        root: ROOT,
        outDirectory: join(ws.base, "compiled-artifact"),
      }).path;
      const emptyBin = join(ws.base, "empty-bin");
      mkdirSync(emptyBin, { recursive: true, mode: 0o755 });
      const stripped = { PATH: emptyBin };
      const serviceProc = spawnTrackedProcess(
        ws,
        artifact,
        ["--json", "state", "service", "start", "--foreground"],
        { environment: stripped },
      );
      try {
        const ready = await waitForServiceReady(ws, 12_000);
        const serviceLock = ready.lock;
        const queueList = await runExecutableJson(ws, artifact, ["queue", "list"], {
          environment: stripped,
          timeoutMs: 15_000,
        });
        expect(queueList.run.exitCode, `${queueList.run.stdout}\n${queueList.run.stderr}`).toBe(0);
        expect(`${queueList.run.stdout}\n${queueList.run.stderr}`).not.toContain(
          "state.service.unavailable",
        );
        const listedEntries = dataOf(queueList.envelope).entries;
        expect(Array.isArray(listedEntries)).toBe(true);
        expect(JSON.stringify(listedEntries)).toContain("GH-901");

        const daemonStarted = await runExecutableJson(ws, artifact, ["daemon", "start"], {
          environment: stripped,
          timeoutMs: 25_000,
        });
        expect(
          daemonStarted.run.exitCode,
          `${daemonStarted.run.stdout}\n${daemonStarted.run.stderr}`,
        ).toBe(0);
        const daemonPid = daemonStartPid(daemonStarted.run);
        expect(daemonPid).toBeDefined();
        ws.trackPid(daemonPid ?? 0);
        await waitUntil(
          () =>
            socketRecords(ws).some((record) => record.kind === "daemon.instance")
              ? true
              : undefined,
          10_000,
          "the daemon instance record over the service socket",
        );
        expect(readLockFile(ws.hostRoot)?.pid).toBe(serviceLock.pid);

        if (daemonPid !== undefined) killPid(daemonPid, "SIGKILL");
        await waitUntil(
          () => (daemonPid === undefined || !isAlive(daemonPid) ? true : undefined),
          5_000,
          "the crashed daemon exit",
        );
        expect(isAlive(serviceLock.pid)).toBe(true);
        expect(queryService(ws, { operation: "status" })?.operation).toBe("status");
        await sleep(3_300);

        const restarted = await runExecutableJson(ws, artifact, ["daemon", "start"], {
          environment: stripped,
          timeoutMs: 25_000,
        });
        expect(restarted.run.exitCode, `${restarted.run.stdout}\n${restarted.run.stderr}`).toBe(0);
        const restartedPid = daemonStartPid(restarted.run);
        expect(restartedPid).toBeDefined();
        expect(restartedPid).not.toBe(daemonPid);
        ws.trackPid(restartedPid ?? 0);
        await waitUntil(
          () =>
            socketRecords(ws).some(
              (record) =>
                record.kind === "daemon.instance" &&
                isObject(record.payload) &&
                record.payload.operation === "taken-over",
            )
              ? true
              : undefined,
          10_000,
          "the taken-over instance record over the service socket",
        );
        expect(readLockFile(ws.hostRoot)?.pid).toBe(serviceLock.pid);

        const listAfterRestart = await runExecutableJson(ws, artifact, ["queue", "list"], {
          environment: stripped,
          timeoutMs: 15_000,
        });
        expect(
          listAfterRestart.run.exitCode,
          `${listAfterRestart.run.stdout}\n${listAfterRestart.run.stderr}`,
        ).toBe(0);
      } finally {
        if (serviceProc.child.pid !== undefined && isAlive(serviceProc.child.pid)) {
          killPid(serviceProc.child.pid, "SIGTERM");
        }
        await Promise.race([serviceProc.exited, sleep(5_000)]);
        if (serviceProc.child.pid !== undefined && isAlive(serviceProc.child.pid)) {
          killPid(serviceProc.child.pid, "SIGKILL");
        }
      }
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

describe("AC-07/AC-04 data — reported read cost and digest identity", () => {
  test("reported state service status over an 8 MiB migrated store with backup completes within 1,000 ms in two byte digest passes with a byte-identical sourceDigest", async () => {
    const ws = makeWorkspace("reported-8mib");
    try {
      const payload = queueEntryPayloadAt("GH-1800", 1, { note: "x".repeat(8 * 1024 * 1024) });
      const record = buildRecord("queue.entry", "queue.entries:GH-1800", 1, payload);
      const seeded = seedLedger(ws, [record]);
      const byteLength = Buffer.byteLength(seeded.text);
      expect(byteLength).toBeGreaterThanOrEqual(8 * 1024 * 1024);
      const expectedDigest = fnv1a64BigInt(new TextEncoder().encode(seeded.text));
      const migrated = await runJson(ws, ["state", "service", "migrate"], { timeoutMs: 60_000 });
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const marker = expectMarkerBackup(ws, expectedDigest, 1, byteLength);
      expect(marker.marker.sourceDigest).toBe(expectedDigest);
      expect(marker.marker.backupDigest).toBe(expectedDigest);
      expect(readFileSync(marker.backupPathResolved).equals(Buffer.from(seeded.text))).toBe(true);

      const harness = buildCountingRuntime(ws);
      const startedAt = performance.now();
      const status = await harness.runtime.status();
      const elapsedMs = performance.now() - startedAt;
      const counts = harness.snapshotCounts();
      expect("data" in status, JSON.stringify(status)).toBe(true);
      if (!("data" in status)) throw new Error("status did not answer data");
      const shard = status.data.shard;
      expect(isObject(shard) ? shard.state : undefined).toBe("migrated");
      const perMiBMs = elapsedMs / 8;
      expect(
        elapsedMs,
        `8 MiB reported read ${elapsedMs.toFixed(1)} ms (${perMiBMs.toFixed(1)} ms/MiB)`,
      ).toBeLessThan(REPLAY_BOUND_MS);
      expect(counts.readTextPaths).not.toContain(ledgerPathOf(ws));
      expect(counts.readTextPaths).not.toContain(marker.backupPathResolved);
      expect(counts.ledgerReadFroms).toBe(1);
      expect(counts.backupReadFroms).toBe(1);
      expect(counts.readFromCalls).toBe(2);
      expect(counts.readFromOffsets).toEqual([0]);
    } finally {
      ws.dispose();
    }
  }, 30_000);
});

/* ------------------------------ GH-417 acceptance ------------------------ */

const GH417_REPO = "github.com/acme/widgets";
const GH417_NOW_ISO = "2026-12-29T10:00:00Z";
const GH417_NOW_MS = Date.parse(GH417_NOW_ISO);
const GH417_TTL_MS = 90_000;

const exchangeServiceFrames = (
  ws: Workspace,
  request: Record<string, unknown>,
  timeoutMs = 1_500,
): readonly StateServiceFrame[] => {
  const transport = createNodeServiceClientTransport({
    root: ws.hostRoot,
    socketPath: socketPathOf(ws),
    environment: { PATH: ws.environment.PATH ?? "/usr/bin:/bin" },
    timeoutMs,
  });
  const frames = transport.exchange({
    hello: helloFrame(),
    request: requestFrame(request),
  });
  const decodedFrames: StateServiceFrame[] = [];
  for (const frame of frames) {
    const decoded = decodeStateServiceFrame(frame);
    if (decoded.ok) decodedFrames.push(decoded.value);
  }
  return decodedFrames;
};

const helloReplyRoots = (frames: readonly StateServiceFrame[]): readonly string[] => {
  for (const frame of frames) {
    if (frame.frame !== "hello-reply") continue;
    return frame.reply.shards.map((shard) => shard.root);
  }
  return [];
};

const findNamedEntries = (root: string, names: readonly string[]): string[] => {
  if (!existsSync(root)) return [];
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (names.includes(entry.name)) {
        found.push(path);
      }
    }
  };
  walk(root);
  return found;
};

const seedQueueEntryInStore = (store: StateStorePort, ref: string): void => {
  const declared = declareQueueEntry(store, {
    ref,
    repository: GH417_REPO,
    repositoryRoot: "/work/widgets",
    priority: 1,
    recordedAt: GH417_NOW_ISO,
    fenceToken: `seed-${ref}`,
  });
  expect(declared.ok).toBe(true);
};

const claimLaneInStore = (
  store: StateStorePort,
  ref: string,
  options: { readonly cap?: number; readonly nowIso?: string; readonly nowMs?: number } = {},
) =>
  claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: options.nowIso ?? GH417_NOW_ISO,
    nowMs: options.nowMs ?? GH417_NOW_MS,
    fenceToken: `claim-${ref}`,
    noRenewal: true,
    lane: {
      maxConcurrentLanes: options.cap ?? 1,
      minPaidBalancePerLane: 0,
    },
  });

const gh417RecoveryPort = (): {
  readonly port: DaemonRecoveryPort;
  readonly restarts: Map<string, EconomicsRestartRecord[]>;
} => {
  const restarts = new Map<string, EconomicsRestartRecord[]>();
  const port: DaemonRecoveryPort = {
    readRestarts: (ref) => ({ ok: true, records: restarts.get(ref) ?? [] }),
    appendRestart: (record) => {
      const list = restarts.get(record.workItemRef) ?? [];
      list.push(record);
      restarts.set(record.workItemRef, list);
      return { ok: true, appended: true, record };
    },
    ensureExhaustion: (record: EconomicsExhaustionRecord) => ({
      ok: true,
      appended: true,
      record,
    }),
    raiseQuestion: ({ ref }) => ({ ok: true, questionId: `q-${ref}` }),
  };
  return { port, restarts };
};

const laneWithExecutionIdentity = (ref: string, root: string) => ({
  schema: DAEMON_LANE_PAYLOAD_SCHEMA,
  ref,
  state: "delivering" as const,
  sessionId: `session-${ref}`,
  processId: process.pid,
  spawnOrdinal: 1,
  recordedAt: GH417_NOW_ISO,
  executionIdentity: {
    launchToken: `launch-${ref}`,
    processGroupId: process.pid,
    leaderProcessStartMs: 1,
    leaderStartMs: 1,
    processStartMs: 1,
    root,
  },
});

const appendExternalLease = (store: StateStorePort, ref: string, effectId: string): void => {
  const acquired = store.acquireFence(`seed-lease-${ref}`);
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return;
  const record = {
    schema: QUEUE_LEASE_SCHEMA,
    leaseId: `${GH417_REPO}#dispatch@${GH417_NOW_ISO}`,
    scope: "worktree" as const,
    repository: GH417_REPO,
    holder: "dispatch",
    ref,
    runner: "dispatch",
    weightClass: "standard" as const,
    operation: "acquired" as const,
    acquiredAt: GH417_NOW_ISO,
    heartbeatAt: GH417_NOW_ISO,
    ttlMs: GH417_TTL_MS,
    recordedAt: GH417_NOW_ISO,
    capacityBasis: "external-operation" as const,
    effectId,
  };
  const appended = store.append(acquired.value.handle, {
    kind: QUEUE_LEASE_RECORD_KIND,
    recordKey: queueLaneLeaseRecordKey(GH417_REPO, ref),
    payload: record,
  });
  expect(appended.ok).toBe(true);
  store.releaseFence(acquired.value.handle);
};

const appendCommandReceiptRecord = (
  store: StateStorePort,
  input: {
    readonly effectId: string;
    readonly status: "applied" | "failed" | "unknown" | "already-applied";
    readonly evidence: readonly { readonly key: string; readonly value: string }[];
    readonly attempt: number;
  },
): void => {
  const appended = appendCommandReceipt(store, `receipt-${input.effectId}-${input.attempt}`, {
    schema: COMMAND_RECEIPT_SCHEMA,
    effectId: input.effectId,
    attempt: input.attempt,
    queryVerdict: "found",
    status: input.status,
    evidence: input.evidence,
    recordedAt: GH417_NOW_ISO,
  });
  expect(appended.ok).toBe(true);
};

describe("GH-417 AC-08 data — one host-scoped state service serves every canonical root", () => {
  test("one host state service advertises and serves two roots and a lazily admitted third root under one host lock and socket with isolated ledgers and host-root scope", async () => {
    const shared = makeSharedHostWorkspace("gh417-host-roots");
    let service: Awaited<ReturnType<typeof startProductionService>> | undefined;
    try {
      const wsA = shared.wsA;
      const wsB = shared.wsB;
      seedLedger(wsA, [queueEntryRecord(1)]);
      service = await startProductionService(wsA);
      await waitForServiceReady(wsA, 5_000);

      const repoC = createRepository(shared.base, "repo-c");
      const stateRootC = productionStateRoot({
        environment: wsA.environment,
        cwd: repoC,
        homeDirectory: shared.home,
        brand: BRAND,
      });
      mkdirSync(stateRootC, { recursive: true, mode: 0o700 });
      const wsC: Workspace = { ...wsA, stateRoot: stateRootC };

      const initialFrames = exchangeServiceFrames(wsA, {
        operation: "status",
        shard: { root: wsB.stateRoot, shard: "group" },
      });
      const initialRoots = helloReplyRoots(initialFrames);
      expect(initialRoots).toContain(wsA.stateRoot);
      expect(initialRoots).toContain(wsB.stateRoot);

      const ready = await waitForServiceReady(wsA, 5_000);
      expect((ready.lock as LockRecordView).scope).toBe(daemonScopeDigest(shared.hostRoot));
      expect(
        findNamedEntries(shared.hostRoot, ["state-service.lock", "state-service.sock"]),
      ).toHaveLength(2);
      expect(findNamedEntries(wsA.stateRoot, ["state-service.lock", "state-service.sock"])).toEqual(
        [],
      );
      expect(findNamedEntries(wsB.stateRoot, ["state-service.lock", "state-service.sock"])).toEqual(
        [],
      );
      expect(findNamedEntries(stateRootC, ["state-service.lock", "state-service.sock"])).toEqual(
        [],
      );

      const statusB = queryService(wsA, {
        operation: "status",
        shard: { root: wsB.stateRoot, shard: "group" },
      });
      expect(statusB?.operation).toBe("status");
      expect(statusB?.body?.root).toBe(wsB.stateRoot);
      const statusC = queryService(wsA, {
        operation: "status",
        shard: { root: stateRootC, shard: "group" },
      });
      expect(statusC?.operation).toBe("status");
      expect(statusC?.body?.root).toBe(stateRootC);
      const lazyFrames = exchangeServiceFrames(wsA, {
        operation: "status",
        shard: { root: wsA.stateRoot, shard: "group" },
      });
      expect(helloReplyRoots(lazyFrames)).toContain(stateRootC);

      const appendB = queryService(wsA, {
        operation: "append",
        shard: { root: wsB.stateRoot, shard: "group" },
        append: { kind: "park", recordKey: "gh417:isolated-b", payload: { marker: "root-b-only" } },
      });
      expect(appendB?.operation).toBe("append");
      const appendC = queryService(wsA, {
        operation: "append",
        shard: { root: stateRootC, shard: "group" },
        append: { kind: "park", recordKey: "gh417:isolated-c", payload: { marker: "root-c-only" } },
      });
      expect(appendC?.operation).toBe("append");

      const ledgerA = existsSync(ledgerPathOf(wsA)) ? readFileSync(ledgerPathOf(wsA), "utf8") : "";
      expect(readFileSync(ledgerPathOf(wsB), "utf8")).toContain("root-b-only");
      expect(readFileSync(ledgerPathOf(wsC), "utf8")).toContain("root-c-only");
      expect(ledgerA).not.toContain("root-b-only");
      expect(ledgerA).not.toContain("root-c-only");
    } finally {
      if (service !== undefined) await service.stop();
      shared.dispose();
    }
  }, 60_000);
});

describe("GH-417 AC-09 data — daemon drain/restart preserves lanes and survivor identity", () => {
  test("the daemon unit renders KillMode=process with no unit dependency and a drain stop leaves a lane process tree alive and detached while a restart keeps one service owner", async () => {
    const unit = renderSystemdUnit({
      binary: "/usr/local/bin/jaiship",
      stateDirectory: "/tmp/jaiship-state",
      environmentName: STATE_DIR_ENV,
      unit: "jaiship.service",
    });
    expect(unit).toContain("KillMode=process");
    expect(unit).toContain("Type=simple");
    expect(unit).toContain("ExecStart=/usr/local/bin/jaiship daemon start --foreground");
    expect(unit).toContain("Restart=on-failure");
    for (const dependency of ["PartOf=", "BindsTo=", "Requires="]) {
      expect(unit).not.toContain(dependency);
    }

    const ws = makeWorkspace("gh417-daemon-lane");
    try {
      seedLedger(ws, [queueEntryRecord(1)]);
      const started = await daemonStart(ws);
      expect(started.exitCode, `${started.stdout}\n${started.stderr}`).toBe(0);
      const daemonPid = daemonStartPid(started);
      ws.trackPid(daemonPid ?? 0);
      expect(daemonPid).toBeDefined();
      await waitForServiceReady(ws, 5_000);

      const laneProcess = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
        cwd: ws.repo,
        env: ws.environment,
        stdio: "ignore",
        detached: true,
      });
      ws.trackChild(laneProcess);
      if (laneProcess.pid === undefined) throw new Error("fixture: lane-process spawn failed");
      ws.trackPid(laneProcess.pid);

      const laneRef = "GH-417";
      const appended = queryService(ws, {
        operation: "append",
        append: {
          kind: "daemon.lane",
          recordKey: `daemon.lanes:${laneRef}`,
          payload: laneRecordPayload(laneRef),
        },
      });
      expect(appended?.operation).toBe("append");

      const stopRun = await runBin(ws, ["--json", "daemon", "stop", "--mode", "drain"]);
      expect(stopRun.exitCode, `${stopRun.stdout}\n${stopRun.stderr}`).toBe(0);
      await waitForDaemonExit(daemonPid);
      expect(isAlive(laneProcess.pid)).toBe(true);
      expect(latestLaneRecord(ws, laneRef)?.state).toBe("detached");
      await waitUntil(
        () =>
          readStateServiceLock(createNodeServiceEdge(), lockPathOf(ws)) === undefined
            ? true
            : undefined,
        10_000,
        "the state service lock release before restart",
      );

      const restarted = await daemonStart(ws);
      expect(restarted.exitCode, `${restarted.stdout}\n${restarted.stderr}`).toBe(0);
      const restartedPid = daemonStartPid(restarted);
      ws.trackPid(restartedPid ?? 0);
      expect(restartedPid).toBeDefined();
      await waitForServiceReady(ws, 5_000);
      expect(isAlive(laneProcess.pid)).toBe(true);
      expect(
        findNamedEntries(ws.hostRoot, ["state-service.lock", "state-service.sock"]),
      ).toHaveLength(2);
    } finally {
      const pid = readLockFile(ws.hostRoot)?.pid;
      if (pid !== undefined) killPid(pid, "SIGTERM");
      ws.dispose();
    }
  }, 60_000);

  test("restart reconciliation parks a lane the launcher cannot vouch for, keeps its execution identity, relaunches nothing and keeps its capacity quarantined", () => {
    const fixture = makeAuditStore("gh417-park");
    try {
      const { store } = fixture;
      const laneRef = "GH-417";
      const seededLane = appendDaemonLane(
        store,
        `seed-${laneRef}`,
        laneWithExecutionIdentity(laneRef, fixture.root),
      );
      expect(seededLane.ok).toBe(true);
      seedQueueEntryInStore(store, laneRef);
      seedQueueEntryInStore(store, "GH-418");
      const held = claimLaneInStore(store, laneRef, { cap: 1 });
      expect(held.ok).toBe(true);

      const recovery = gh417RecoveryPort();
      const reconciled = reconcileDaemon({
        store,
        fenceToken: "recon-gh417",
        instanceId: "instance-gh417",
        nowIso: GH417_NOW_ISO,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: recovery.port,
      });
      expect(reconciled.ok).toBe(true);
      if (reconciled.ok) {
        const decision = reconciled.decisions.find((entry) => entry.ref === laneRef);
        expect(decision?.action).toBe("park");
      }
      const lanes = readDaemonLanes(store);
      expect(lanes.ok).toBe(true);
      if (lanes.ok) {
        const latest: unknown = lanes.records.at(-1);
        expect(isObject(latest) ? latest["state"] : undefined).toBe("parked");
        expect(JSON.stringify(latest)).toContain(`launch-${laneRef}`);
        expect(JSON.stringify(latest)).not.toContain('"state":"failed"');
      }
      expect((recovery.restarts.get(laneRef) ?? []).length).toBe(0);

      const staleMs = GH417_NOW_MS + GH417_TTL_MS + 1_000;
      const staleIso = new Date(staleMs).toISOString();
      const next = claimLaneInStore(store, "GH-418", {
        cap: 1,
        nowIso: staleIso,
        nowMs: staleMs,
      });
      expect(next.ok).toBe(false);
      if (!next.ok) expect(next.code).toBe("queue.lease-conflict");
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-417 AC-10 data — process capacity releases only on allowed evidence", () => {
  test("a lane lease past TTL stays counted as quarantined capacity for lane-cap admission and the conflict remedy no longer claims TTL releases capacity", () => {
    const fixture = makeAuditStore("gh417-process-capacity");
    try {
      const { store } = fixture;
      seedQueueEntryInStore(store, "GH-100");
      seedQueueEntryInStore(store, "GH-101");
      const first = claimLaneInStore(store, "GH-100", { cap: 1 });
      expect(first.ok).toBe(true);
      const staleMs = GH417_NOW_MS + GH417_TTL_MS + 1_000;
      const staleIso = new Date(staleMs).toISOString();

      const blocked = claimLaneInStore(store, "GH-101", {
        cap: 1,
        nowIso: staleIso,
        nowMs: staleMs,
      });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.code).toBe("queue.lease-conflict");
        expect(blocked.detail).toContain("lane-cap");
      }
      const leaseConflict = ERROR_TABLE.find((entry) => entry.code === "queue.lease-conflict");
      expect(leaseConflict).toBeDefined();
      const hint = leaseConflict?.remediationHint ?? "";
      expect(hint).not.toMatch(/heartbeat age to reach the lease TTL|lease TTL, then retry/iu);
      expect(hint).not.toMatch(/TTL[^.;]*retry/iu);

      const released = releaseQueueLease(store, {
        ref: "GH-100",
        nowIso: staleIso,
        nowMs: staleMs,
        fenceToken: "release-gh100",
      });
      expect(released.ok).toBe(true);
      const admitted = claimLaneInStore(store, "GH-101", {
        cap: 1,
        nowIso: staleIso,
        nowMs: staleMs,
      });
      expect(admitted.ok).toBe(true);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-417 AC-11 data — external-operation capacity releases only on effect-owner provider evidence", () => {
  for (const terminalStatus of ["applied", "failed"] as const) {
    test(`external-operation lease capacity stays quarantined until a terminal ${terminalStatus} CommandReceiptRecord carries provider evidence for the lease effectId`, () => {
      const fixture = makeAuditStore(`gh417-external-${terminalStatus}`);
      try {
        const { store } = fixture;
        const ref = "GH-200";
        const otherRef = "GH-201";
        const effectId = "effect-gh417-1";
        const otherEffectId = "effect-gh417-other";
        seedQueueEntryInStore(store, ref);
        seedQueueEntryInStore(store, otherRef);
        appendExternalLease(store, ref, effectId);
        const staleMs = GH417_NOW_MS + GH417_TTL_MS + 1_000;
        const staleIso = new Date(staleMs).toISOString();

        const quarantined = claimLaneInStore(store, otherRef, {
          cap: 1,
          nowIso: staleIso,
          nowMs: staleMs,
        });
        expect(quarantined.ok).toBe(false);
        if (!quarantined.ok) {
          expect(quarantined.code).toBe("queue.lease-conflict");
          expect(quarantined.detail).toContain("lane-cap");
        }

        appendCommandReceiptRecord(store, {
          effectId,
          status: "unknown",
          evidence: [{ key: "provider", value: "pending" }],
          attempt: 1,
        });
        appendCommandReceiptRecord(store, {
          effectId,
          status: "applied",
          evidence: [],
          attempt: 2,
        });
        appendCommandReceiptRecord(store, {
          effectId: otherEffectId,
          status: terminalStatus,
          evidence: [{ key: "provider", value: "ok" }],
          attempt: 3,
        });
        const stillQuarantined = claimLaneInStore(store, otherRef, {
          cap: 1,
          nowIso: staleIso,
          nowMs: staleMs,
        });
        expect(stillQuarantined.ok).toBe(false);
        if (!stillQuarantined.ok) expect(stillQuarantined.code).toBe("queue.lease-conflict");
        const beforeTerminal = readQueueLeases(store);
        expect(beforeTerminal.ok).toBe(true);
        if (beforeTerminal.ok) {
          const leakedReleaseEvidence = beforeTerminal.records.some((record) => {
            const raw: unknown = record;
            if (!isObject(raw) || raw["ref"] !== ref) return false;
            const evidence = raw["releaseEvidence"];
            return Array.isArray(evidence) && evidence.length > 0;
          });
          expect(leakedReleaseEvidence).toBe(false);
        }

        appendCommandReceiptRecord(store, {
          effectId,
          status: terminalStatus,
          evidence: [{ key: "provider", value: "ok" }],
          attempt: 4,
        });
        const leases = readQueueLeases(store);
        expect(leases.ok).toBe(true);
        if (leases.ok) {
          const hasReleaseEvidence = leases.records.some((record) => {
            const raw: unknown = record;
            if (!isObject(raw) || raw["ref"] !== ref) return false;
            const evidence = raw["releaseEvidence"];
            return Array.isArray(evidence) && evidence.length > 0;
          });
          expect(hasReleaseEvidence).toBe(true);
        }
        const admitted = claimLaneInStore(store, otherRef, {
          cap: 1,
          nowIso: staleIso,
          nowMs: staleMs,
        });
        expect(admitted.ok).toBe(true);
      } finally {
        removeRoot(fixture.root);
      }
    }, 30_000);
  }
});

describe("GH-417 AC-12 data — lane output is written directly to lane files with no service-held pipe", () => {
  test("the host spawn starter opens lane-owned stdout and stderr files before spawn, passes their descriptors to the child and keeps writing after the consumer stops reading", async () => {
    mkdirSync(BASE_DIR, { recursive: true });
    const root = mkdtempSync(join(BASE_DIR, "gh417-output-"));
    try {
      const stdoutPath = join(root, "lane.stdout.log");
      const stderrPath = join(root, "lane.stderr.log");
      const script = [
        'process.stdout.write(JSON.stringify({ line: "first" }) + "\\n");',
        'process.stderr.write("stderr-first\\n");',
        'setTimeout(() => { process.stdout.write(JSON.stringify({ line: "second" }) + "\\n"); }, 250);',
        "setTimeout(() => { process.exit(0); }, 450);",
      ].join("\n");
      const starter = createHostSpawnStarter();
      const baseOptions: HarnessSpawnStreamOptions = {
        cwd: root,
        env: {},
        handleTimeoutMs: 5_000,
      };
      const options: HarnessSpawnStreamOptions = Object.assign({}, baseOptions, {
        stdoutPath,
        stderrPath,
        stdoutFile: stdoutPath,
        stderrFile: stderrPath,
        stdoutFilePath: stdoutPath,
        stderrFilePath: stderrPath,
        outputFiles: { stdout: stdoutPath, stderr: stderrPath },
      });
      const stream = starter(process.execPath, ["-e", script], options);
      const iterator = stream.lines[Symbol.asyncIterator]();
      const first = await iterator.next();
      expect(first.done).toBe(false);
      expect(String(first.value)).toContain('"line":"first"');
      if (typeof iterator.return === "function") await iterator.return();
      let fd1Target: string | undefined;
      let fd2Target: string | undefined;
      if (process.platform === "linux" && stream.pid !== undefined) {
        try {
          fd1Target = readlinkSync(`/proc/${String(stream.pid)}/fd/1`);
          fd2Target = readlinkSync(`/proc/${String(stream.pid)}/fd/2`);
        } catch {
          // the child may already have exited
        }
      }
      const result = await stream.completion;
      expect(result.status, JSON.stringify(result.stderr)).toBe(0);
      expect(existsSync(stdoutPath)).toBe(true);
      expect(existsSync(stderrPath)).toBe(true);
      const stdoutText = existsSync(stdoutPath) ? readFileSync(stdoutPath, "utf8") : "";
      const stderrText = existsSync(stderrPath) ? readFileSync(stderrPath, "utf8") : "";
      expect(stdoutText).toContain('"line":"first"');
      expect(stdoutText).toContain('"line":"second"');
      expect(stderrText).toContain("stderr-first");
      if (process.platform === "linux") {
        expect(fd1Target ?? "").not.toStartWith("pipe:");
        expect(fd1Target ?? "").toEndWith("lane.stdout.log");
        expect(fd2Target ?? "").not.toStartWith("pipe:");
        expect(fd2Target ?? "").toEndWith("lane.stderr.log");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
