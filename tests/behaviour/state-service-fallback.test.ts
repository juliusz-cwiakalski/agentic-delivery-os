/**
 * TC-06 — the CLI reads and writes with and without the service and never
 * double-writes (GH-489 AC-06, API-6, DEC-04).
 *
 * No live service and `--no-service` use the offline O(1) file path: a state
 * WRITE prints one warning line, a READ is silent (TDR-0090 D6); a live lock
 * whose socket is unreachable refuses `state.service.unavailable` and lands
 * nothing; a live reachable service routes through the client.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createNodeProcessPort } from "../../packages/adapters/src/daemon/index";
import { type CommandProgram, runCli } from "../../packages/cli/src/index";
import {
  composeProductionStateStore,
  createProductionComposer,
} from "../../packages/cli/src/production";
import type {
  StateRecord,
  StateServiceClientTransportPort,
  StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import {
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_MAX_FRAME_BYTES,
} from "../../packages/core/src/contracts/index";
import { foldOutboxLag } from "../../packages/core/src/domain/outbox-async";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  createStateServiceClient,
  createStateServiceGroupCommitWriter,
  createStateServiceServer,
  decodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository } from "../fixtures/projects/temp-repos";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const TMP = join(process.cwd(), "tmp", "tmpdir");

const identityFor = (directory: string): StateStoreIdentity => ({
  level: "local",
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: directory,
});

const offlineStore = (identity: StateStoreIdentity) =>
  createSingleStateStore(identity, { driver: "jsonl", edge: createNodeStateEdge() });

const observedOwnStartMs = (): number => createNodeProcessPort().startTimeMs?.(process.pid) ?? 1;

const liveLock = (hostRoot: string): void => {
  mkdirSync(hostRoot, { recursive: true });
  writeFileSync(
    join(hostRoot, "state-service.lock"),
    `${JSON.stringify({
      token: "lock-live",
      pid: process.pid,
      processStartMs: observedOwnStartMs(),
      buildId: "test-client",
      acquiredAtMs: 1,
    })}\n`,
  );
};

const throwingTransport = (): StateServiceClientTransportPort => ({
  exchange: () => {
    throw { code: "state.service.unavailable", detail: "socket-unreachable" };
  },
});

const withRoots = (
  label: string,
  body: (roots: { host: string; cloneRoot: string }) => void,
): void => {
  mkdirSync(TMP, { recursive: true });
  const base = mkdtempSync(join(TMP, `gh489-fallback-${label}-`));
  try {
    const host = join(base, "host");
    const cloneRoot = join(host, "projects", "checkout");
    mkdirSync(host, { recursive: true, mode: 0o700 });
    mkdirSync(cloneRoot, { recursive: true, mode: 0o700 });
    body({ host, cloneRoot });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
};

describe("TC-06 the composition picks the file path, the service, or a refusal", () => {
  test("no live lock uses the file path, returns one warning, and lands a local write", () => {
    withRoots("absent", ({ host, cloneRoot }) => {
      const identity = identityFor(cloneRoot);
      const composed = composeProductionStateStore({
        identity,
        hostRoot: host,
        noService: false,
        processId: process.pid,
        processStartMs: 1,
        buildId: "test-client",
        environment: {},
        offline: () => offlineStore(identity),
      });
      expect(composed.decision.kind).toBe("file");
      if (composed.decision.kind !== "file") throw new Error("not file");
      expect(composed.decision.warning).toBe(
        "no resident state service is live: using the offline O(1) file path",
      );
      const acquired = composed.store.acquireFence("fence-1");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error("fence refused");
      expect(
        composed.store.append(acquired.value.handle, {
          kind: "park",
          recordKey: "offline:1",
          payload: { v: 1 },
        }).ok,
      ).toBe(true);
      expect(existsSync(join(cloneRoot, "ledger.default.jsonl"))).toBe(true);
    });
  }, 30_000);

  test("--no-service forces the file path with its own single warning", () => {
    withRoots("disabled", ({ host, cloneRoot }) => {
      const identity = identityFor(cloneRoot);
      const composed = composeProductionStateStore({
        identity,
        hostRoot: host,
        noService: true,
        processId: process.pid,
        processStartMs: 1,
        buildId: "test-client",
        environment: {},
        serviceClientTransport: throwingTransport,
        offline: () => offlineStore(identity),
      });
      expect(composed.decision.kind).toBe("file");
      if (composed.decision.kind !== "file") throw new Error("not file");
      expect(composed.decision.warning).toBe(
        "state service disabled (--no-service): using the offline file path",
      );
      expect(composed.store.read({ requiredKeys: [] }).ok).toBe(true);
    });
  }, 30_000);

  test("a live lock whose socket is unreachable refuses and lands nothing", () => {
    withRoots("unreachable", ({ host, cloneRoot }) => {
      const identity = identityFor(cloneRoot);
      liveLock(host);
      const composed = composeProductionStateStore({
        identity,
        hostRoot: host,
        noService: false,
        processId: process.pid,
        processStartMs: 1,
        buildId: "test-client",
        environment: {},
        serviceClientTransport: throwingTransport,
        offline: () => offlineStore(identity),
      });
      expect(composed.decision).toEqual({
        kind: "unavailable",
        code: "state.service.unavailable",
      });
      const acquired = composed.store.acquireFence("fence-1");
      expect(acquired.ok).toBe(false);
      if (acquired.ok) throw new Error("fence should be refused");
      expect(acquired.error.code).toBe("state.service.unavailable");
      const read = composed.store.read({ requiredKeys: [] });
      expect(read.ok).toBe(false);
      if (read.ok) throw new Error("read should be refused");
      expect(read.error.code).toBe("state.service.unavailable");
      // Nothing landed on the file path.
      expect(existsSync(join(cloneRoot, "ledger.default.jsonl"))).toBe(false);
      expect(existsSync(join(cloneRoot, "fence.default.lock"))).toBe(false);
    });
  }, 30_000);

  test("a live reachable service routes every write through the service", () => {
    withRoots("service", ({ host, cloneRoot }) => {
      const identity = identityFor(cloneRoot);
      liveLock(host);
      const backend = buildServiceBackend({ edge: createMemoryEdge(), root: cloneRoot });
      const transport = createSyncClientTransport(backend.server);
      const composed = composeProductionStateStore({
        identity,
        hostRoot: host,
        noService: false,
        processId: process.pid,
        processStartMs: 1,
        buildId: "test-client",
        environment: {},
        serviceClientTransport: () => transport,
        offline: () => {
          throw new Error("the offline path must not be built when the service is live");
        },
      });
      expect(composed.decision.kind).toBe("service");
      const acquired = composed.store.acquireFence("fence-1");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) throw new Error("fence refused");
      expect(
        composed.store.append(acquired.value.handle, {
          kind: "park",
          recordKey: "service:1",
          payload: { v: 1 },
        }).ok,
      ).toBe(true);
      expect(backend.engine.recordCount()).toBe(1);
      // The client wrote no local ledger; the service's own edge did.
      expect(existsSync(join(cloneRoot, "ledger.default.jsonl"))).toBe(false);
    });
  }, 30_000);

  const fallbackWarningLines = (stderr: string): string[] =>
    stderr.split("\n").filter((line) => line.includes("no resident state service is live"));

  const composedProgram = async (
    base: string,
    command: string,
  ): Promise<{ program: CommandProgram; brand: typeof SYNTHETIC_BRAND }> => {
    const cwd = join(base, "checkout");
    const home = join(base, "home");
    mkdirSync(join(cwd, ".git"), { recursive: true });
    mkdirSync(home, { recursive: true });
    const brand = SYNTHETIC_BRAND;
    const program = (await createProductionComposer({
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment: { HOME: home, PATH: "/usr/bin:/bin" },
      cwd,
      homeDirectory: home,
      workingName: brand.binaryName,
      processId: 4242,
      signalHost: { once: () => undefined, removeListener: () => undefined },
    })(brand, { command, groupScoped: false })) as CommandProgram;
    return { program, brand };
  };

  test("a composed state READ falls back silently, with no warning line", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh489-fallback-cli-read-"));
    try {
      const { program, brand } = await composedProgram(base, "state");
      const stdout = bufferSink();
      const stderr = bufferSink();
      const exitCode = await runCli(
        ["state", "verify", "--json"],
        { stdout, stderr },
        {
          brand,
          clock: { now: () => 1 },
          newRunId: () => "run-gh489-fallback-read",
          secrets: [],
          program,
        },
      );
      expect(exitCode).toBe(0);
      expect(fallbackWarningLines(stderr.value)).toHaveLength(0);
      expect(stderr.value).toBe("");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("a composed state WRITE fallback prints exactly one warning line to stderr", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh489-fallback-cli-write-"));
    try {
      const { program, brand } = await composedProgram(base, "queue");
      const stdout = bufferSink();
      const stderr = bufferSink();
      const exitCode = await runCli(
        ["queue", "add", "GH-901", "--json"],
        { stdout, stderr },
        {
          brand,
          clock: { now: () => 1 },
          newRunId: () => "run-gh489-fallback-write",
          secrets: [],
          program,
        },
      );
      expect(exitCode).toBe(0);
      expect(fallbackWarningLines(stderr.value)).toHaveLength(1);
      expect(stderr.value.trim()).toBe(
        "no resident state service is live: using the offline O(1) file path",
      );
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

/* -------------------------------------------------------------------------- */
/* GH-531 acceptance criteria AC-10, AC-11 and AC-13.                         */
/* -------------------------------------------------------------------------- */

const SENTINEL = "UNRELATED-BULK-SENTINEL-7f3a9c";
const ALLOWED_READ_PREFIX = /^(queue\.|dispatch\.|daemon\.|merge\.held-landing:)/u;

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const decodeJsonFrame = (bytes: Uint8Array): unknown => {
  if (bytes.length < 4) return undefined;
  const declared = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false);
  if (bytes.length < 4 + declared) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + declared))) as unknown;
  } catch {
    return undefined;
  }
};

type WireObservation = {
  readonly requestFrames: unknown[];
  readonly replyFrames: Uint8Array[];
  readonly readRecordsRequests: Record<string, unknown>[];
  readonly responseRecordKeys: string[];
  readonly responseRecordPayloads: unknown[];
  readonly refusalReasons: string[];
  unreadableReplies: number;
};

const createObservedTransport = (
  server: Parameters<typeof createSyncClientTransport>[0],
): {
  readonly transport: StateServiceClientTransportPort;
  readonly observation: WireObservation;
} => {
  const base = createSyncClientTransport(server);
  const observation: WireObservation = {
    requestFrames: [],
    replyFrames: [],
    readRecordsRequests: [],
    responseRecordKeys: [],
    responseRecordPayloads: [],
    refusalReasons: [],
    unreadableReplies: 0,
  };
  const transport: StateServiceClientTransportPort = {
    exchange: (input) => {
      const requestFrame = decodeJsonFrame(input.request);
      observation.requestFrames.push(requestFrame);
      if (
        isRecordValue(requestFrame) &&
        requestFrame.frame === "request" &&
        requestFrame.operation === "readRecords" &&
        isRecordValue(requestFrame.readRecords)
      ) {
        observation.readRecordsRequests.push(requestFrame.readRecords);
      }
      const replies = base.exchange(input);
      for (const bytes of replies) {
        observation.replyFrames.push(bytes);
        const frame = decodeJsonFrame(bytes);
        if (frame === undefined) {
          observation.unreadableReplies += 1;
          continue;
        }
        if (
          isRecordValue(frame) &&
          frame.frame === "response" &&
          frame.operation === "readRecords" &&
          isRecordValue(frame.body) &&
          Array.isArray(frame.body.records)
        ) {
          for (const record of frame.body.records) {
            if (isRecordValue(record) && typeof record.key === "string") {
              observation.responseRecordKeys.push(record.key);
            }
            if (isRecordValue(record)) {
              observation.responseRecordPayloads.push(record.payload);
            }
          }
        }
        if (
          isRecordValue(frame) &&
          frame.frame === "refusal" &&
          isRecordValue(frame.refusal) &&
          typeof frame.refusal.reason === "string"
        ) {
          observation.refusalReasons.push(frame.refusal.reason);
        }
      }
      return replies;
    },
  };
  return { transport, observation };
};

const liveGroupRecords = (): readonly StateRecord[] => [
  buildRecord("queue.entry", "queue.entries:GH-320", 1, {
    schema: "delivery.queue.entry.v1",
    ref: "GH-320",
    priority: 5,
    recordedAt: "2026-11-07T10:00:00Z",
  }),
  buildRecord("dispatch.lane", "dispatch.lanes:GH-320", 2, {
    schema: "delivery.dispatch.lane.v1",
    ref: "GH-320",
    repository: "github.com/acme/widgets",
    attemptId: "attempt-1",
    sessionId: "session-1",
    harnessKind: "opencode",
    owner: { processId: 4242, startedAt: "2026-11-07T09:00:00Z" },
    iterationOrdinal: 1,
    restartsConsumed: 0,
    state: "active",
    recordedAt: "2026-11-07T10:00:00Z",
  }),
  buildRecord("daemon.lane", "daemon.lanes:GH-320", 3, {
    schema: "delivery.daemon.lane.v1",
    ref: "GH-320",
    state: "delivering",
    spawnOrdinal: 1,
    recordedAt: "2026-11-07T10:00:00Z",
  }),
  buildRecord("audit.invocation", "audit.bulk:1", 4, {
    sentinel: SENTINEL,
    blob: "unrelated-bulk-payload",
  }),
];

const createLiveServiceCli = async (
  label: string,
  records: readonly StateRecord[],
): Promise<{
  readonly brand: typeof SYNTHETIC_BRAND;
  readonly backend: ReturnType<typeof buildServiceBackend>;
  readonly observed: ReturnType<typeof createObservedTransport>;
  readonly stateRoot: string;
  readonly run: (
    argv: readonly string[],
  ) => Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }>;
  readonly dispose: () => void;
}> => {
  mkdirSync(TMP, { recursive: true });
  const base = mkdtempSync(join(TMP, `gh531-live-${label}-`));
  const cwd = createRepository(base, "checkout");
  const home = join(base, "home");
  const hostRoot = join(base, "host");
  mkdirSync(home, { recursive: true });
  mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
  const brand = SYNTHETIC_BRAND;
  const stateRootEnv = `${brand.environmentPrefix.toUpperCase().replace(/_+$/u, "")}_STATE_DIR`;
  const environment: Readonly<Record<string, string>> = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    [stateRootEnv]: hostRoot,
  };
  const stateRoot = productionStateRoot({
    environment,
    cwd,
    homeDirectory: home,
    brand,
  });
  liveLock(hostRoot);
  const baseBackend = buildServiceBackend({
    edge: createMemoryEdge(),
    root: stateRoot,
    records,
  });
  const writer = createStateServiceGroupCommitWriter(baseBackend.edge, baseBackend.engine);
  const server = createStateServiceServer({
    buildId: "test-build",
    primaryRoot: stateRoot,
    servedRoots: [stateRoot],
    now: baseBackend.edge.now,
    foldOutboxLag,
    load: () => ({ ok: true, value: baseBackend.engine }),
    commit: (_root, _engine, requests) => {
      const committed = writer.appendBatch({ path: baseBackend.ledgerPath }, requests);
      return committed.ok
        ? {
            ok: true,
            value: {
              outcomes: committed.value.outcomes,
              records: committed.value.records.length,
              fsyncLatencyMs: committed.value.fsyncLatencyMs,
            },
          }
        : { ok: false, error: { reason: "service-unavailable", detail: committed.detail } };
    },
    admin: (_root, request) => {
      if (request.operation === "fence") return { ok: true, value: { held: false, stale: false } };
      if (request.operation === "replaceDocument") {
        return {
          ok: true,
          value: {
            name: request.document.name,
            path: `${stateRoot}/documents.default/${request.document.name}`,
            sequence: baseBackend.engine.currentSeq(),
          },
        };
      }
      return {
        ok: false,
        error: {
          reason: "service-unavailable",
          detail: "admin operation not composed by the acceptance fixture",
        },
      };
    },
    status: (root, engine) => ({
      root,
      seq: engine.currentSeq(),
      byteOffset: engine.currentByteOffset(),
      lastChecksum: engine.currentChecksum(),
      records: engine.recordCount(),
    }),
  });
  const backend = { ...baseBackend, server };
  const observed = createObservedTransport(server);
  const program = (await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    serviceClientTransport: () => observed.transport,
  })(brand)) as CommandProgram;
  let tick = 0;
  const run = async (
    argv: readonly string[],
  ): Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }> => {
    tick += 1;
    const stdout = bufferSink();
    const stderr = bufferSink();
    const exitCode = await runCli(
      argv,
      { stdout, stderr },
      {
        brand,
        clock: { now: () => 1_700_000_000_000 + tick },
        newRunId: () => `run-gh531-ac-${label}-${tick}`,
        secrets: [],
        program,
      },
    );
    return { exitCode, stdout: stdout.value, stderr: stderr.value };
  };
  return {
    brand,
    backend,
    observed,
    stateRoot,
    run,
    dispose: () => rmSync(base, { recursive: true, force: true }),
  };
};

const expectWireFrameWithinBound = (bytes: Uint8Array): void => {
  expect(bytes.length).toBeGreaterThanOrEqual(4);
  if (bytes.length < 4) return;
  const declared = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false);
  expect(declared).toBe(bytes.length - 4);
  expect(declared).toBeLessThanOrEqual(STATE_SERVICE_MAX_FRAME_BYTES);
};

const identityForLiveRoot = (stateDirectory: string): StateStoreIdentity => ({
  level: "local",
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory,
});

describe("TC-01 a store over the frame bound serves live reads and writes", () => {
  test("TC-01 queue list, queue add and client.readRecords succeed over a live service larger than 16,777,216 bytes", async () => {
    const records: StateRecord[] = [
      buildRecord("queue.entry", "queue.entries:GH-320", 1, {
        schema: "delivery.queue.entry.v1",
        ref: "GH-320",
        priority: 5,
        recordedAt: "2026-11-07T10:00:00Z",
      }),
    ];
    for (let index = 0; index < 17; index += 1) {
      records.push(
        buildRecord("audit.invocation", `audit.bulk:${index + 1}`, index + 2, {
          sentinel: SENTINEL,
          blob: "x".repeat(1_000_000),
        }),
      );
    }
    const live = await createLiveServiceCli("tc01", records);
    try {
      const listed = await live.run(["queue", "list", "--json"]);
      expect(listed.exitCode, `${listed.stdout}\n${listed.stderr}`).toBe(0);
      expect(`${listed.stdout}${listed.stderr}`).not.toContain("state.service.unavailable");

      const added = await live.run(["queue", "add", "GH-901", "--json"]);
      expect(added.exitCode, `${added.stdout}\n${added.stderr}`).toBe(0);
      expect(`${added.stdout}${added.stderr}`).not.toContain("state.service.unavailable");

      const relisted = await live.run(["queue", "list", "--json"]);
      expect(relisted.exitCode, `${relisted.stdout}\n${relisted.stderr}`).toBe(0);
      const listData = JSON.parse(relisted.stdout) as {
        readonly data?: { readonly entries?: readonly { readonly ref?: string }[] };
      };
      const refs = (listData.data?.entries ?? []).map((entry) => entry.ref);
      expect(refs).toContain("GH-320");
      expect(refs).toContain("GH-901");

      const transport = createSyncClientTransport(live.backend.server);
      const client = createStateServiceClient({
        identity: identityForLiveRoot(live.stateRoot),
        transport,
        client: TEST_CLIENT_IDENTITY,
      });
      const read = client.readRecords();
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.records.length).toBe(records.length + 1);
        const sequences = read.value.records.map((record) => record.sequence);
        expect(sequences).toEqual([...sequences].sort((left, right) => left - right));
        expect(new Set(sequences).size).toBe(sequences.length);
      }
    } finally {
      live.dispose();
    }
  }, 30_000);
});

describe("AC-10 narrow family reads transmit no unrelated records", () => {
  test("AC-10 queue list, queue add and lanes list transmit only allowed family records", async () => {
    const live = await createLiveServiceCli("ac10", liveGroupRecords());
    try {
      const listed = await live.run(["queue", "list", "--json"]);
      expect(listed.exitCode, `${listed.stdout}\n${listed.stderr}`).toBe(0);
      expect(`${listed.stdout}${listed.stderr}`).not.toContain("state.service.unavailable");

      const added = await live.run(["queue", "add", "GH-901", "--json"]);
      expect(added.exitCode, `${added.stdout}\n${added.stderr}`).toBe(0);
      expect(`${added.stdout}${added.stderr}`).not.toContain("state.service.unavailable");

      const relisted = await live.run(["queue", "list", "--json"]);
      expect(relisted.exitCode, `${relisted.stdout}\n${relisted.stderr}`).toBe(0);

      const lanes = await live.run(["lanes", "list", "--json"]);
      expect(lanes.exitCode, `${lanes.stdout}\n${lanes.stderr}`).toBe(0);

      const requests = live.observed.observation.readRecordsRequests;
      expect(requests.length).toBeGreaterThan(0);
      for (const request of requests) {
        const prefix = request.keyPrefix;
        expect(typeof prefix).toBe("string");
        if (typeof prefix === "string") expect(prefix).toMatch(ALLOWED_READ_PREFIX);
      }

      const keys = live.observed.observation.responseRecordKeys;
      expect(keys.length).toBeGreaterThan(0);
      const unrelatedKeys = keys.filter((key) => !ALLOWED_READ_PREFIX.test(key));
      const unrelatedRecordCount = unrelatedKeys.length;
      expect(unrelatedRecordCount).toBe(0);
      expect(unrelatedKeys).toEqual([]);

      const listData = JSON.parse(relisted.stdout) as {
        readonly data?: { readonly entries?: readonly { readonly ref?: string }[] };
      };
      const refs = (listData.data?.entries ?? []).map((entry) => entry.ref);
      expect(refs).toContain("GH-320");
      expect(refs).toContain("GH-901");
    } finally {
      live.dispose();
    }
  }, 30_000);
});

describe("AC-11 a store over the 16 MB frame bound serves live reads and writes", () => {
  test("AC-11 queue list, queue add and client.readRecords succeed without unavailable or oversize frames", async () => {
    const records: StateRecord[] = [
      buildRecord("queue.entry", "queue.entries:GH-320", 1, {
        schema: "delivery.queue.entry.v1",
        ref: "GH-320",
        priority: 5,
        recordedAt: "2026-11-07T10:00:00Z",
      }),
    ];
    for (let index = 0; index < 18; index += 1) {
      records.push(
        buildRecord("audit.invocation", `audit.bulk:${index + 1}`, index + 2, {
          sentinel: SENTINEL,
          blob: "x".repeat(1_000_000),
        }),
      );
    }
    const live = await createLiveServiceCli("ac11", records);
    try {
      const listed = await live.run(["queue", "list", "--json"]);
      expect(listed.exitCode, `${listed.stdout}\n${listed.stderr}`).toBe(0);
      expect(`${listed.stdout}${listed.stderr}`).not.toContain("state.service.unavailable");

      const added = await live.run(["queue", "add", "GH-901", "--json"]);
      expect(added.exitCode, `${added.stdout}\n${added.stderr}`).toBe(0);
      expect(`${added.stdout}${added.stderr}`).not.toContain("state.service.unavailable");

      const relisted = await live.run(["queue", "list", "--json"]);
      expect(relisted.exitCode, `${relisted.stdout}\n${relisted.stderr}`).toBe(0);
      const listData = JSON.parse(relisted.stdout) as {
        readonly data?: { readonly entries?: readonly { readonly ref?: string }[] };
      };
      const refs = (listData.data?.entries ?? []).map((entry) => entry.ref);
      expect(refs).toContain("GH-320");
      expect(refs).toContain("GH-901");

      const directObserved = createObservedTransport(live.backend.server);
      const client = createStateServiceClient({
        identity: identityForLiveRoot(live.stateRoot),
        transport: directObserved.transport,
        client: TEST_CLIENT_IDENTITY,
      });
      const read = client.readRecords();
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.records.length).toBe(records.length + 1);
        const sequences = read.value.records.map((record) => record.sequence);
        const sorted = [...sequences].sort((left, right) => left - right);
        expect(sequences).toEqual(sorted);
        expect(new Set(sequences).size).toBe(sequences.length);
        expect(new Set(read.value.records.map((record) => record.key)).size).toBe(
          read.value.records.length,
        );
      }
      expect(directObserved.observation.readRecordsRequests.length).toBeGreaterThan(1);

      for (const frame of live.observed.observation.replyFrames) {
        expectWireFrameWithinBound(frame);
      }
      for (const frame of directObserved.observation.replyFrames) {
        expectWireFrameWithinBound(frame);
      }
    } finally {
      live.dispose();
    }
  }, 30_000);
});

describe("AC-13 no unrelated record payload leaks over the service", () => {
  test("AC-13 wire frames, returned records and command output never contain the unrelated sentinel", async () => {
    const live = await createLiveServiceCli("ac13", liveGroupRecords());
    try {
      const outputs: { readonly stdout: string; readonly stderr: string }[] = [];
      const commands: readonly (readonly string[])[] = [
        ["queue", "list", "--json"],
        ["queue", "add", "GH-902", "--json"],
        ["lanes", "list", "--json"],
      ];
      for (const argv of commands) {
        const result = await live.run(argv);
        expect(result.exitCode).toBe(0);
        outputs.push({ stdout: result.stdout, stderr: result.stderr });
      }

      const directObserved = createObservedTransport(live.backend.server);
      const client = createStateServiceClient({
        identity: identityForLiveRoot(live.stateRoot),
        transport: directObserved.transport,
        client: TEST_CLIENT_IDENTITY,
      });
      const read = client.readRecords("queue.");
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.records.every((record) => record.key.startsWith("queue."))).toBe(true);
      }

      const replyFrames = [
        ...live.observed.observation.replyFrames,
        ...directObserved.observation.replyFrames,
      ];
      expect(replyFrames.length).toBeGreaterThan(0);
      for (const frame of replyFrames) {
        expect(new TextDecoder().decode(frame)).not.toContain(SENTINEL);
      }
      for (const output of outputs) {
        expect(output.stdout).not.toContain(SENTINEL);
        expect(output.stderr).not.toContain(SENTINEL);
      }
      const keys = [
        ...live.observed.observation.responseRecordKeys,
        ...directObserved.observation.responseRecordKeys,
      ];
      expect(keys.some((key) => !ALLOWED_READ_PREFIX.test(key))).toBe(false);
      expect(JSON.stringify(live.observed.observation.responseRecordPayloads)).not.toContain(
        SENTINEL,
      );
      expect(JSON.stringify(directObserved.observation.responseRecordPayloads)).not.toContain(
        SENTINEL,
      );
    } finally {
      live.dispose();
    }
  }, 30_000);
});

describe("TC-04 live-service queue and lanes reads stay within allowed prefixes", () => {
  test("TC-04 queue list, queue add and lanes list transmit only queue., dispatch., daemon. and merge.held-landing: records", async () => {
    const live = await createLiveServiceCli("tc04", liveGroupRecords());
    try {
      const listed = await live.run(["queue", "list", "--json"]);
      expect(listed.exitCode, `${listed.stdout}\n${listed.stderr}`).toBe(0);
      const added = await live.run(["queue", "add", "GH-901", "--json"]);
      expect(added.exitCode, `${added.stdout}\n${added.stderr}`).toBe(0);
      const lanes = await live.run(["lanes", "list", "--json"]);
      expect(lanes.exitCode, `${lanes.stdout}\n${lanes.stderr}`).toBe(0);

      const requests = live.observed.observation.readRecordsRequests;
      expect(requests.length).toBeGreaterThan(0);
      for (const request of requests) {
        const prefix = request.keyPrefix;
        expect(typeof prefix).toBe("string");
        if (typeof prefix === "string") expect(prefix).toMatch(ALLOWED_READ_PREFIX);
      }
      const keys = live.observed.observation.responseRecordKeys;
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter((key) => !ALLOWED_READ_PREFIX.test(key))).toEqual([]);
      expect(JSON.stringify(live.observed.observation.responseRecordPayloads)).not.toContain(
        SENTINEL,
      );
      for (const frame of live.observed.observation.replyFrames) {
        expect(new TextDecoder().decode(frame)).not.toContain(SENTINEL);
      }
    } finally {
      live.dispose();
    }
  }, 30_000);
});

/* -------------------------------------------------------------------------- */
/* GH-540 AC-02/PROOF-02/TC-02 live queue commands over a large read frame     */
/* -------------------------------------------------------------------------- */

setDefaultTimeout(120_000);

const isObjectValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fileUrl = (relativePath: string): string =>
  pathToFileURL(join(process.cwd(), relativePath)).href;

const liveQueueChildSource =
  (): string => `const { readFileSync, writeFileSync } = await import("node:fs");
const { join } = await import("node:path");
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { createNodeServiceTransport } = await import(${JSON.stringify(fileUrl("packages/adapters/src/service/index.ts"))});
const { createStateServiceServer, createStateServiceGroupCommitWriter } = await import(${JSON.stringify(fileUrl("packages/core/src/state/service/index.ts"))});
const { foldOutboxLag } = await import(${JSON.stringify(fileUrl("packages/core/src/domain/outbox-async.ts"))});
const { buildRecord } = await import(${JSON.stringify(fileUrl("packages/core/src/state/ledger.ts"))});
const { buildServiceBackend, createMemoryEdge } = await import(${JSON.stringify(fileUrl("tests/fixtures/state/service-harness.ts"))});
const records = [buildRecord("queue.entry", "queue.entries:GH-320", 1, { schema: "delivery.queue.entry.v1", ref: "GH-320", repository: "github.com/acme/widgets", repositoryRoot: "/tmp/acme-repo", priority: 5, recordedAt: "2026-11-07T10:00:00Z" })];
for (let index = 0; index < 50; index += 1) {
  const ref = "GH-" + String(950 + index);
  records.push(buildRecord("queue.entry", "queue.entries:" + ref, index + 2, { schema: "delivery.queue.entry.v1", ref, repository: "github.com/acme/" + "r".repeat(13000), repositoryRoot: "/tmp/acme-repo", priority: 100, recordedAt: "2026-11-07T10:00:00Z" }));
}
const edge = createMemoryEdge();
const baseBackend = buildServiceBackend({ edge, root: config.stateRoot, records });
const writer = createStateServiceGroupCommitWriter(baseBackend.edge, baseBackend.engine);
const server = createStateServiceServer({
  buildId: "test-build",
  primaryRoot: config.stateRoot,
  servedRoots: [config.stateRoot],
  now: baseBackend.edge.now,
  foldOutboxLag,
  load: () => ({ ok: true, value: baseBackend.engine }),
  commit: (_root, _engine, requests) => {
    const committed = writer.appendBatch({ path: baseBackend.ledgerPath }, requests);
    return committed.ok
      ? { ok: true, value: { outcomes: committed.value.outcomes, records: committed.value.records.length, fsyncLatencyMs: committed.value.fsyncLatencyMs } }
      : { ok: false, error: { reason: "service-unavailable", detail: committed.detail } };
  },
  admin: (_root, request) => {
    if (request.operation === "fence") return { ok: true, value: { held: false, stale: false } };
    if (request.operation === "replaceDocument") {
      return { ok: true, value: { name: request.document.name, path: config.stateRoot + "/documents.default/" + request.document.name, sequence: baseBackend.engine.currentSeq() } };
    }
    return { ok: false, error: { reason: "service-unavailable", detail: "admin operation not composed by the GH-540 fixture" } };
  },
  status: (root, engine) => ({ root, seq: engine.currentSeq(), byteOffset: engine.currentByteOffset(), lastChecksum: engine.currentChecksum(), records: engine.recordCount() }),
});
const transport = createNodeServiceTransport({ root: config.hostRoot, socketPath: config.socketPath, lockOwned: () => true });
let connectionIndex = 0;
await transport.listen((connection) => {
  connectionIndex += 1;
  const captured = [];
  const wrapped = {
    id: connection.id,
    write: (bytes) => {
      captured.push(Buffer.from(bytes));
      writeFileSync(join(config.captureDir, "connection-" + String(connectionIndex) + ".bin"), Buffer.concat(captured));
      connection.write(bytes);
    },
    onBytes: (handler) => connection.onBytes(handler),
    onClose: (handler) => connection.onClose(handler),
    close: () => connection.close(),
  };
  const session = server.openConnection(wrapped);
  wrapped.onBytes((bytes) => {
    for (const encoded of session.receive(bytes)) wrapped.write(encoded);
  });
  wrapped.onClose(() => session.close());
});
process.stdout.write("READY\\n");
`;

const readReady = async (proc: ReturnType<typeof Bun.spawn>): Promise<void> => {
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) {
      const stderr = await new Response(proc.stderr).text();
      throw new Error(`service child exited before READY: ${stderr}`);
    }
    text += decoder.decode(chunk.value, { stream: true });
    if (text.includes("READY")) {
      reader.releaseLock();
      return;
    }
  }
};

const splitCapturedFrames = (bytes: Uint8Array): readonly Uint8Array[] => {
  const frames: Uint8Array[] = [];
  let offset = 0;
  while (offset + 4 <= bytes.length) {
    const declared = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
    const end = offset + 4 + declared;
    if (end > bytes.length) break;
    frames.push(bytes.slice(offset, end));
    offset = end;
  }
  return frames;
};

describe("AC-02 live queue list and add succeed through the real Node transport on a large queue read frame", () => {
  test("queue list --json and queue add GH-901 --json exit 0 without state.service.unavailable, list GH-901 and observe a queue read reply frame above 600,000 bytes intact", async () => {
    mkdirSync(TMP, { recursive: true });
    const base = mkdtempSync(join(TMP, "gh540-fallback-live-"));
    try {
      const cwd = createRepository(base, "checkout");
      const home = join(base, "home");
      mkdirSync(home, { recursive: true });
      const hostRoot = join(base, "host");
      mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
      chmodSync(hostRoot, 0o700);
      const captureDir = join(base, "captures");
      mkdirSync(captureDir, { recursive: true });
      const brand = SYNTHETIC_BRAND;
      const stateRootEnv = `${brand.environmentPrefix.toUpperCase().replace(/_+$/u, "")}_STATE_DIR`;
      const environment: Readonly<Record<string, string>> = {
        HOME: home,
        PATH: "/usr/bin:/bin",
        [stateRootEnv]: hostRoot,
      };
      const stateRoot = productionStateRoot({
        environment,
        cwd,
        homeDirectory: home,
        brand,
      });
      mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
      liveLock(hostRoot);
      const socketPath = join(hostRoot, "state-service.sock");
      const scriptPath = join(base, "queue-service-child.ts");
      writeFileSync(scriptPath, liveQueueChildSource());
      const configPath = join(base, "queue-service-child-config.json");
      writeFileSync(configPath, JSON.stringify({ hostRoot, stateRoot, socketPath, captureDir }));
      const child = Bun.spawn([process.execPath, scriptPath, configPath], {
        cwd: process.cwd(),
        stdout: "pipe",
        stderr: "pipe",
      });
      try {
        await readReady(child);
        const program = (await createProductionComposer({
          harnessVersionProbe: async () => ({
            status: "answered" as const,
            stdout: "opencode v2.3.2",
          }),
          environment,
          cwd,
          homeDirectory: home,
          workingName: brand.binaryName,
          processId: 4242,
          signalHost: { once: () => undefined, removeListener: () => undefined },
        })(brand, { command: "queue", groupScoped: false })) as CommandProgram;
        let tick = 0;
        const run = async (
          argv: readonly string[],
        ): Promise<{
          readonly exitCode: number;
          readonly stdout: string;
          readonly stderr: string;
        }> => {
          tick += 1;
          const stdout = bufferSink();
          const stderr = bufferSink();
          const exitCode = await runCli(
            argv,
            { stdout, stderr },
            {
              brand,
              clock: { now: () => 1_700_000_000_000 + tick },
              newRunId: () => `run-gh540-live-${tick}`,
              secrets: [],
              program,
            },
          );
          return { exitCode, stdout: stdout.value, stderr: stderr.value };
        };

        const listed = await run(["queue", "list", "--json"]);
        expect(listed.exitCode, `${listed.stdout}\n${listed.stderr}`).toBe(0);
        expect(`${listed.stdout}${listed.stderr}`).not.toContain("state.service.unavailable");

        const added = await run(["queue", "add", "GH-901", "--json"]);
        expect(added.exitCode, `${added.stdout}\n${added.stderr}`).toBe(0);
        expect(`${added.stdout}${added.stderr}`).not.toContain("state.service.unavailable");

        const relisted = await run(["queue", "list", "--json"]);
        expect(relisted.exitCode, `${relisted.stdout}\n${relisted.stderr}`).toBe(0);
        expect(`${relisted.stdout}${relisted.stderr}`).not.toContain("state.service.unavailable");
        const listData = JSON.parse(relisted.stdout) as {
          readonly data?: { readonly entries?: readonly { readonly ref?: string }[] };
        };
        const refs = (listData.data?.entries ?? []).map((entry) => entry.ref);
        expect(refs).toContain("GH-320");
        expect(refs).toContain("GH-901");

        const captureFiles = readdirSync(captureDir)
          .filter((name) => name.endsWith(".bin"))
          .sort();
        expect(captureFiles.length).toBeGreaterThan(0);
        let queueReadResponseFrames = 0;
        let largestQueueReadFrame = 0;
        let observedSeededQueueRecord = false;
        for (const file of captureFiles) {
          const frames = splitCapturedFrames(new Uint8Array(readFileSync(join(captureDir, file))));
          for (const frame of frames) {
            expect(frame.length).toBeGreaterThanOrEqual(4);
            if (frame.length < 4) continue;
            const declared = new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, false);
            expect(declared).toBe(frame.length - 4);
            const decoded = decodeStateServiceFrame(frame);
            expect(decoded.ok).toBe(true);
            if (!decoded.ok) continue;
            if (decoded.value.frame !== "response") continue;
            if (decoded.value.operation !== "readRecords") continue;
            queueReadResponseFrames += 1;
            largestQueueReadFrame = Math.max(largestQueueReadFrame, frame.length);
            const body = decoded.value.body;
            if (!isObjectValue(body)) continue;
            const records = body["records"];
            if (!Array.isArray(records)) continue;
            for (const record of records) {
              if (isObjectValue(record) && record["key"] === "queue.entries:GH-320") {
                observedSeededQueueRecord = true;
              }
            }
          }
        }
        expect(queueReadResponseFrames).toBeGreaterThan(0);
        expect(largestQueueReadFrame).toBeGreaterThan(600_000);
        expect(observedSeededQueueRecord).toBe(true);
      } finally {
        child.kill();
        await child.exited;
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});
