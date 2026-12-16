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
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
} from "../../packages/adapters/src/service/index";
import { buildTokenOf, injectedBuildIdentity } from "../../packages/cli/src/build-identity";
import { createProductionComposer } from "../../packages/cli/src/production";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  DAEMON_LANE_PAYLOAD_SCHEMA,
  DOCTOR_EVIDENCE_REASONS,
  type DoctorCheck,
  STATE_PROTOCOL_VERSION,
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_MIGRATION_SCHEMA,
  type StateServiceLockRecord,
} from "../../packages/core/src/contracts/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import {
  acquireStateServiceLock,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  loadVerifiedStateServiceEngine,
  readStateServiceLock,
} from "../../packages/core/src/state/service/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository } from "../fixtures/projects/temp-repos";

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

const runEntryProcess = (
  ws: Workspace,
  entry: string,
  argv: readonly string[],
  options: { readonly timeoutMs?: number; readonly environment?: Record<string, string> } = {},
): Promise<BinRun> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry, ...argv], {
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
          `timed out running ${entry} ${argv.join(" ")}\nstdout: ${stdout}\nstderr: ${stderr}`,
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

const runBin = (
  ws: Workspace,
  argv: readonly string[],
  options: { readonly timeoutMs?: number; readonly environment?: Record<string, string> } = {},
): Promise<BinRun> => runEntryProcess(ws, BIN, argv, options);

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

const readLockFile = (hostRoot: string): StateServiceLockRecord | undefined => {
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
    if (!Number.isInteger(pid) || token.length === 0) return undefined;
    return { token, pid, processStartMs, buildId, acquiredAtMs };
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

const rewriteLockBuildId = (ws: Workspace, buildId: string): StateServiceLockRecord => {
  const lock = readStateServiceLock(createNodeServiceEdge(), lockPathOf(ws));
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
  expect(isObject(perRoot) ? perRoot[ws.stateRoot] : undefined).toBe(expectedCount);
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
  });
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
  });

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
  });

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
  });

  test("a same-build live lock that never answers fails daemon start, releases its lock and names state service stop then retry without signalling or replacing it", async () => {
    const ws = makeWorkspace("daemon-silent");
    try {
      const records = [1, 2].map((ordinal) => queueEntryRecord(ordinal));
      const seeded = seedLedger(ws, records);
      const migrated = await runJson(ws, ["state", "service", "migrate"]);
      expect(migrated.run.exitCode, `${migrated.run.stdout}\n${migrated.run.stderr}`).toBe(0);
      const silent = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
        cwd: ws.repo,
        env: ws.environment,
        stdio: "ignore",
      });
      ws.trackChild(silent);
      if (silent.pid === undefined) throw new Error("fixture: silent-process spawn failed");
      ws.trackPid(silent.pid);
      const edge = createNodeServiceEdge();
      const acquired = acquireStateServiceLock(edge, lockPathOf(ws), {
        token: "silent-lock",
        pid: silent.pid,
        processStartMs: Math.max(0, Date.now() - 1_000),
        buildId: DAEMON_BUILD_ID,
        acquiredAtMs: edge.now(),
      });
      expect(acquired.state).toBe("acquired");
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
  });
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
    });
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
  });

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
        perRootCounts: { [ws.stateRoot]: records.length },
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
  });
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
  });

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
  });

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
  });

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
  });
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
  });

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
  });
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
  });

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
  });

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
  });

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
  });
});
