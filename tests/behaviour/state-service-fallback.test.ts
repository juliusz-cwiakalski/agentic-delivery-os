/**
 * TC-06 — the CLI reads and writes with and without the service and never
 * double-writes (GH-489 AC-06, API-6, DEC-04).
 *
 * No live service and `--no-service` use the offline O(1) file path: a state
 * WRITE prints one warning line, a READ is silent (TDR-0090 D6); a live lock
 * whose socket is unreachable refuses `state.service.unavailable` and lands
 * nothing; a live reachable service routes through the client.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { composeProductionStateStore } from "../../packages/cli/src/production";
import { createProductionComposer } from "../../packages/cli/src/production";
import { type CommandProgram, runCli } from "../../packages/cli/src/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import type {
  StateServiceClientTransportPort,
  StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
} from "../fixtures/state/service-harness";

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

const liveLock = (hostRoot: string): void => {
  mkdirSync(hostRoot, { recursive: true });
  writeFileSync(
    join(hostRoot, "state-service.lock"),
    `${JSON.stringify({
      token: "lock-live",
      pid: process.pid,
      processStartMs: 1,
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
  });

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
  });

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
  });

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
  });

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
  });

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
  });
});
