/**
 * TC-DAEMON-010, 014, 015 — the mount is prompt-required, the production
 * composer registers it unconditionally, and selection completes through the
 * entrypoint without opening state.
 *
 * TC-DAEMON-015 is the only case in the change that asserts the selection
 * surface: `runEntrypoint` is invoked here and nowhere earlier, and it
 * supersedes the selection half the handler-level gates deliberately omit.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import {
  PROMPT_REQUIRED_COMMANDS,
  runEntrypoint,
  selectPromptRequiredProgram,
} from "../../packages/cli/src/entrypoint";
import type { CommandProgram } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  type ProductionPeakProfiles,
} from "../../packages/cli/src/production";
import {
  appendDaemonLane,
  appendDispatchLane,
  readDispatchAttempts,
  readDispatchLanes,
  runSupervisionCycle,
} from "../../packages/core/src/app/index";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { shapeDaemonLane } from "../../packages/core/src/domain/daemon-lane";
import {
  createProviderObservationRecord,
  persistProviderObservation,
  persistProviderResolution,
} from "../../packages/core/src/provider/index";
import { createParkRecord } from "../../packages/core/src/provider/parks";
import {
  createMountClock,
  createMountHarness,
  createRecordingSupervisor,
  mountComposition,
  openMountStore,
  productionStateRoot,
} from "../fixtures/daemon/mount-harness";
import * as conditionalRegistration from "../fixtures/daemon/mount-mutants/conditional-registration";
import { appendHeartbeat, appendInstance, scopeOf } from "../fixtures/daemon/mount-states";
import { SINGLE_WINDOW_RULES } from "../fixtures/provider/profile/gh413-rules";
import {
  createProductionQueueHarness,
  makeCheckout,
  makeHarnessHome,
  PROVIDER_PROFILES_CONFIG,
  PROVIDER_PROFILES_CONFIG_FILE,
  removeHome,
} from "../fixtures/queue/production/harness";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";
import { bufferSink } from "../golden/helpers";

const invoke = async (options: {
  readonly argv: readonly string[];
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly cwd: string;
  readonly compose?: (brand: never) => CommandProgram;
}) => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: options.environment,
    cwd: options.cwd,
    homeDirectory: options.home,
    workingName: "example-product",
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    daemonEntry: "/abs/example-product",
  });
  let calls = 0;
  const composeProgram =
    options.compose ??
    ((brand: never) => {
      calls += 1;
      return composer(brand);
    });
  const exitCode = await runEntrypoint(options.argv, {
    streams: { stdout, stderr },
    environment: options.environment,
    configuredWorkingName: "example-product",
    composeProgram: composeProgram as never,
    clock: { now: () => 1 },
    newRunId: () => "run-daemon-mount",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value, composerCalls: calls };
};

describe("TC-DAEMON-010 the family is prompt-required and composed unconditionally", () => {
  test("daemon is a member exactly once and the set grew by one", () => {
    expect(PROMPT_REQUIRED_COMMANDS.filter((command) => command === "daemon")).toHaveLength(1);
    // The delivered sixteen families, plus the GH-286 mount, the GH-288
    // `projects` family, and the GH-290 `events` family: one member per
    // prompt-required command, no duplicate.
    expect([...PROMPT_REQUIRED_COMMANDS]).toHaveLength(44);
  }, 30_000);

  test("the composed program registers the declared grammar unchanged", () => {
    const harness = createMountHarness({ label: "prod-010" });
    try {
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: { HOME: harness.home, PATH: "/usr/bin" },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
      })(harness.brand);
      const daemon = program.commands.daemon;
      expect(daemon).toBeDefined();
      expect(daemon?.flags).toEqual(["--foreground", "--live", "--mode"]);
      expect(daemon?.requiresValue).toEqual(["--mode"]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("selection completes without the containment throw", () => {
    const harness = createMountHarness({ label: "prod-010b" });
    try {
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: { HOME: harness.home, PATH: "/usr/bin" },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
      })(harness.brand);
      const selected = selectPromptRequiredProgram(program);
      expect(Object.keys(selected.commands).sort()).toEqual([...PROMPT_REQUIRED_COMMANDS].sort());
      expect(Object.keys(selected.commands).filter((name) => name === "daemon")).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a case-local mutation omitting daemon from the declarative set names it", async () => {
    const source = await Bun.file(
      join(process.cwd(), "packages/cli/src/help/prompt-required-commands.ts"),
    ).text();
    const directory = join(process.cwd(), "tmp", "tmpdir", "mutants", "omit-daemon");
    mkdirSync(directory, { recursive: true });
    const file = join(directory, "prompt-required-commands.ts");
    writeFileSync(file, source.replace('  "daemon",\n', ""));
    const mutated = (await import(`${file}?mutant=${Date.now()}`)) as {
      PROMPT_REQUIRED_COMMANDS: readonly string[];
    };
    expect(mutated.PROMPT_REQUIRED_COMMANDS).not.toContain("daemon");
    expect(mutated.PROMPT_REQUIRED_COMMANDS).toHaveLength(PROMPT_REQUIRED_COMMANDS.length - 1);
  }, 30_000);
});

describe("TC-DAEMON-014 a composition with every optional input absent", () => {
  test("registers and selects the family with no entry path, supervisor, or signal host", () => {
    const harness = createMountHarness({ label: "prod-014" });
    try {
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: { HOME: harness.home, PATH: "/usr/bin" },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
      })(harness.brand);
      expect(program.commands.daemon).toBeDefined();
      const selected = selectPromptRequiredProgram(program);
      expect(selected.commands.daemon).toBeDefined();
      expect([...PROMPT_REQUIRED_COMMANDS]).toHaveLength(44);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("three fact sets compose the same registered family", () => {
    const harness = createMountHarness({ label: "prod-014b" });
    try {
      const supervisor = createRecordingSupervisor();
      const factSets: readonly Record<string, unknown>[] = [
        {
          environment: { HOME: harness.home, PATH: "/usr/bin" },
          daemonEntry: "/abs/entry",
          supervisor: supervisor.port,
          processId: 4242,
          signalHost: { once: () => undefined, removeListener: () => undefined },
        },
        { environment: { HOME: harness.home, PATH: "/usr/bin" }, daemonEntry: "/abs/entry" },
        { environment: { HOME: harness.home, PATH: "/usr/bin" } },
      ];
      for (const facts of factSets) {
        const program = createProductionComposer({
          harnessVersionProbe: async () => ({
            status: "answered" as const,
            stdout: "opencode v2.3.2",
          }),
          cwd: harness.root,
          homeDirectory: harness.home,
          workingName: harness.brand.binaryName,
          ...(facts as object),
        } as never)(harness.brand);
        expect(program.commands.daemon?.flags).toEqual(["--foreground", "--live", "--mode"]);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-015 selection and containment through the entrypoint", () => {
  test("`daemon status` is never the containment identity", async () => {
    const harness = createMountHarness({ label: "prod-015a" });
    try {
      const run = await invoke({
        argv: ["--json", "daemon", "status"],
        environment: { HOME: harness.home, PATH: "/usr/bin" },
        home: harness.home,
        cwd: harness.root,
      });
      expect([0, 1, 2]).toContain(run.exitCode);
      const envelope = JSON.parse(run.stdout) as {
        data?: unknown;
        error?: { code?: string; category?: string; summary?: string };
      };
      expect(envelope.error?.code).not.toBe("fallback.internal");
      expect(envelope.error?.category).not.toBe("platform");
      expect(envelope.error?.summary ?? "").not.toContain("not part of the composed");
      const daemonEnvelope =
        envelope.data !== undefined ||
        (envelope.error?.code ?? "").startsWith("daemon.") ||
        envelope.error?.code === "config.value.invalid";
      expect(daemonEnvelope).toBe(true);
      expect(run.stderr).not.toContain("unknown flag");
      expect(run.stderr).not.toContain("unknown argument");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the nine unresolvable-outcome invocations refuse as config.value.invalid at exit 1", async () => {
    const root = join(process.cwd(), "tmp", `gh286-015-${Date.now()}`);
    mkdirSync(root, { recursive: true });
    const invocations = [
      ["daemon", "start"],
      ["daemon", "start", "--foreground"],
      ["daemon", "stop"],
      ["daemon", "stop", "--mode", "drain"],
      ["daemon", "stop", "--mode", "immediate"],
      ["daemon", "status"],
      ["daemon", "status", "--live"],
      ["daemon", "install"],
      ["daemon", "uninstall"],
    ] as const;
    try {
      for (const argv of invocations) {
        const run = await invoke({
          argv: ["--json", ...argv],
          environment: {},
          home: "",
          cwd: root,
        });
        expect(run.exitCode).toBe(1);
        const envelope = JSON.parse(run.stdout) as {
          data?: unknown;
          error?: { code?: string; category?: string };
        };
        expect(envelope.data).toBeUndefined();
        expect(envelope.error?.code).toBe("config.value.invalid");
        expect(envelope.error?.category).toBe("user");
      }
    } finally {
      const { rmSync } = await import("node:fs");
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("help and version stay pure through the entrypoint", async () => {
    const harness = createMountHarness({ label: "prod-015b" });
    try {
      const purityComposer = (): CommandProgram => {
        throw new Error("the daemon composition must not be invoked for help or version");
      };
      const invocations = [
        ["--help"],
        ["daemon", "--help"],
        ["daemon", "start", "--help"],
        ["daemon", "stop", "--help"],
        ["daemon", "status", "--help"],
        ["daemon", "install", "--help"],
        ["daemon", "uninstall", "--help"],
        ["--version"],
      ] as const;
      for (const argv of invocations) {
        const run = await invoke({
          argv,
          environment: { HOME: harness.home },
          home: harness.home,
          cwd: harness.root,
          compose: purityComposer,
        });
        expect(run.exitCode).toBe(0);
        expect(run.stdout.length).toBeGreaterThan(0);
      }
      // Nothing was created by any of the pure invocations.
      expect(existsSync(`${harness.home}/${harness.brand.stateDirectoryName}`)).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the control: a non-daemon prompt-required command still resolves", async () => {
    const harness = createMountHarness({ label: "prod-015c" });
    try {
      const run = await invoke({
        argv: ["--json", "status"],
        environment: { HOME: harness.home },
        home: harness.home,
        cwd: harness.root,
      });
      // A delivered prompt-required command still resolves, so the equality in
      // step 1 is the full prompt-required set and not a daemon-only set.
      expect(run.exitCode).toBe(0);
      const envelope = JSON.parse(run.stdout) as { data?: unknown; error?: unknown };
      expect(envelope.error).toBeUndefined();
      expect(envelope.data).toBeDefined();
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the conditional-registration mutant is caught by the composition claim", () => {
    const text = readFileSync(join(process.cwd(), "packages/cli/src/production.ts"), "utf8");
    expect(conditionalRegistration.violates(text)).toBe(false);
    const mutated = conditionalRegistration.apply(text);
    expect(conditionalRegistration.violates(mutated)).toBe(true);
  }, 30_000);
});

describe("TC-DAEMON-063/070 the production configuration-acquisition path", () => {
  const writeUserConfig = (
    harness: ReturnType<typeof createMountHarness>,
    body: string,
  ): string => {
    const directory = join(harness.home, ".config", harness.brand.configDirectoryName);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "config.yaml"), body);
    return directory;
  };

  const compose = (harness: ReturnType<typeof createMountHarness>) =>
    createProductionComposer({
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment: {
        HOME: harness.home,
        PATH: "/usr/bin",
        [`${harness.brand.environmentPrefix.toUpperCase().replace(/_+$/u, "")}_STATE_DIR`]:
          harness.stateDirectory,
      },
      cwd: harness.root,
      homeDirectory: harness.home,
      workingName: harness.brand.binaryName,
      daemonEntry: `${harness.root}/bin/${harness.brand.binaryName}`,
    })(harness.brand);

  /** The project state root the composed daemon uses for these facts. */
  const projectRootOf = (harness: ReturnType<typeof createMountHarness>): string =>
    productionStateRoot({
      environment: {
        HOME: harness.home,
        [`${harness.brand.environmentPrefix.toUpperCase().replace(/_+$/u, "")}_STATE_DIR`]:
          harness.stateDirectory,
      },
      cwd: harness.root,
      homeDirectory: harness.home,
      brand: harness.brand,
    });

  const queueDegraded = async (program: ReturnType<typeof compose>) => {
    const result = await program.commands.queue?.handler({
      positionals: ["list"],
      flags: {},
      global: {},
    } as never);
    if (result === undefined || "error" in result) throw new Error("queue list did not answer");
    return (result.data as { readonly degraded: readonly string[] }).degraded;
  };

  test("(a) a configured socket path, heartbeat interval, and lock staleness reach the runtime", async () => {
    const harness = createMountHarness({ label: "prod-config-a" });
    try {
      // The delivered settings rule refuses a socket path outside the state
      // directory, so the configured path is inside the project state root.
      const projectRoot = projectRootOf(harness);
      const configuredSocket = `${projectRoot}/configured.sock`;
      writeUserConfig(
        harness,
        [
          "daemon:",
          `  socket-path: ${configuredSocket}`,
          "  heartbeat-interval: 1234",
          "  lock-staleness: 60000",
          "",
        ].join("\n"),
      );
      // A 40 s old beat is inside the configured bound and outside the default.
      // The durable records live in the project state root the composition opens.
      const store = openMountStore(projectRoot);
      appendInstance(store, { pid: 4321, scope: scopeOf(projectRoot) });
      appendHeartbeat(store, {
        instanceId: "instance-live",
        beatAt: new Date(Date.now() - 40_000).toISOString(),
      });
      const program = compose(harness);
      const status = await program.commands.daemon?.handler({
        positionals: ["status"],
        flags: {},
        global: {},
      } as never);
      expect(status !== undefined && "data" in status).toBe(true);
      if (status !== undefined && "data" in status) {
        const data = status.data as {
          socket: { path: string };
          heartbeat: { intervalMs: number };
        };
        expect(data.socket.path).toBe(configuredSocket);
        expect(data.heartbeat.intervalMs).toBe(1234);
      }
      // The configured staleness reaches the queue projection: the same 40 s
      // beat would be `daemon-unreachable` under the shipped 30 s default.
      expect(await queueDegraded(program)).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("(b) an absent configuration resolves the shipped defaults, never a re-derived literal", async () => {
    const harness = createMountHarness({ label: "prod-config-b" });
    try {
      const program = compose(harness);
      const status = await program.commands.daemon?.handler({
        positionals: ["status"],
        flags: {},
        global: {},
      } as never);
      expect(status !== undefined && "data" in status).toBe(true);
      if (status !== undefined && "data" in status) {
        const data = status.data as {
          socket: { path: string };
          heartbeat: { intervalMs: number };
        };
        expect(data.socket.path).toBe(`${projectRootOf(harness)}/daemon.sock`);
        expect(data.heartbeat.intervalMs).toBe(5_000);
      }
      const source = readFileSync(join(process.cwd(), "packages/cli/src/production.ts"), "utf8");
      // The delivered resolver has one call site at the composing seam (GH-288
      // AC-F6-4), so production consumes that seam's helper and still derives
      // no literal of its own.
      expect(source).toContain("resolveProjectDaemonSettings");
      expect(source).not.toContain("daemon.sock");
      expect(source).not.toContain("5_000");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("(c) an acquired invalid daemon branch composes the refusing runtime while queue and lanes degrade", async () => {
    const harness = createMountHarness({ label: "prod-config-c" });
    try {
      writeUserConfig(harness, ["daemon:", "  heartbeat-interval: 1.5", ""].join("\n"));
      const program = compose(harness);
      for (const invocation of [
        { positionals: ["start"], flags: {} },
        { positionals: ["start"], flags: { "--foreground": true } },
        { positionals: ["stop"], flags: {} },
        { positionals: ["status"], flags: {} },
        { positionals: ["install"], flags: {} },
        { positionals: ["uninstall"], flags: {} },
      ] as const) {
        const result = await program.commands.daemon?.handler({
          positionals: [...invocation.positionals],
          flags: { ...invocation.flags },
          global: {},
        } as never);
        expect(result !== undefined && "error" in result).toBe(true);
        if (result !== undefined && "error" in result) {
          expect(result.error.code).toBe("config.value.invalid");
          expect(result.error.kind).toBe("config");
        }
      }
      // No lock, transport, socket, entry path, or supervisor scope is composed.
      expect(existsSync(`${harness.stateDirectory}/daemon.sock`)).toBe(false);
      expect(existsSync(`${harness.stateDirectory}/daemon.lock`)).toBe(false);
      // In that same cell the read side keeps reporting `daemon-unreachable`.
      expect(await queueDegraded(program)).toEqual(["daemon-unreachable"]);
      const lanes = await program.commands.lanes?.handler({
        positionals: ["list"],
        flags: {},
        global: {},
      } as never);
      expect(lanes !== undefined && "data" in lanes).toBe(true);
      if (lanes !== undefined && "data" in lanes) {
        expect((lanes.data as { degraded: readonly string[] }).degraded).toEqual([
          "daemon-unreachable",
        ]);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-421 daemon composition forwards the shared peak-pause watch", () => {
  test("daemon-compose passes supervision.peakPause into runSupervisionCycle", () => {
    const source = readFileSync(join(process.cwd(), "packages/cli/src/daemon-compose.ts"), "utf8");
    expect(source).toContain("peakPause");
    expect(source).toContain("runSupervisionCycle");
    expect(source).toMatch(/supervision\.peakPause/);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 PH-07 — production wiring regression cases                          */
/* ------------------------------------------------------------------------- */

const ORIGIN = "https://github.com/owner/repo.git";

const productionBrand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!resolved.ok) throw new Error("brand resolution failed");
  return resolved.value;
})();

const modelAfterFlag = (args: readonly string[], flag: string): string | undefined => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const seedQueuePark = (
  store: ReturnType<typeof openStore>["store"],
  input: {
    readonly ref: string;
    readonly cause: "peak-window" | "quota-exhausted" | "balance-below-floor";
    readonly until?: string;
    readonly recoveryState?: "parked" | "clear-observed";
  },
  ordinal: number,
): void => {
  const acquired = store.acquireFence(`seed-queue-park-${String(ordinal)}`);
  if (!acquired.ok) throw new Error("fence refused");
  const payload = {
    schema: "delivery.queue.park.v1",
    ref: input.ref,
    cause: input.cause,
    conditionType: input.cause === "peak-window" ? "provider-window" : "provider-quota",
    condition:
      input.cause === "peak-window" && input.until !== undefined
        ? { type: "provider-window", expiresAt: input.until }
        : { type: "provider-quota" },
    recheckMs: 60_000,
    evaluatedAt: "2026-11-12T06:00:00.000Z",
    recoveryState: input.recoveryState ?? "parked",
    recordedAt: "2026-11-12T06:00:00.000Z",
    ...(input.until === undefined ? {} : { until: input.until, windowEnd: input.until }),
  };
  const appended = store.append(acquired.value.handle, {
    kind: "queue.park",
    recordKey: `queue.parks:${input.ref}`,
    payload: payload as never,
  });
  store.releaseFence(acquired.value.handle);
  if (!appended.ok) throw new Error("park append failed");
};

describe("GH-421 TC-40 production conditionsFor, all-cause closures, and daemon peakPause", () => {
  test("conditionsFor reads provider observations and parks, closures cover every cause, and daemon mounts peakPause", async () => {
    const root = makeTempRoot("gh421-prod-watch");
    const { store } = openStore(makeIdentity(root));
    const nowMs = Date.parse("2026-11-12T06:00:00.000Z");
    const resetMs = nowMs + 3_600_000;
    const profiles: ProductionPeakProfiles = {
      provider: {
        defaultChain: "default",
        credentials: {
          "provider-a": { sourceKey: { style: "literal", name: "PROVIDER_A_KEY" } },
          "provider-b": { sourceKey: { style: "literal", name: "PROVIDER_B_KEY" } },
        },
        entries: {
          "provider-a": { name: "provider-a", class: "subscription", enabled: true },
          "provider-b": { name: "provider-b", class: "subscription", enabled: true },
          "provider-c": { name: "provider-c", class: "subscription", enabled: true },
        },
        chains: {
          default: {
            name: "default",
            entries: ["provider-a", "provider-b", "provider-c"],
            allowPaidFallback: false,
          },
        },
      },
      profile: {
        tiers: { build: { name: "build" } },
        profiles: {
          base: {
            name: "base",
            tier: "build",
            providers: ["provider-a", "provider-b"],
            seats: {
              pm: {
                model: "provider-a/model-large",
                pacingClass: "judgment",
                capability: "text-only",
              },
            },
            agentOverrides: {},
          },
          backup: {
            name: "backup",
            tier: "build",
            providers: ["provider-b"],
            seats: {
              pm: {
                model: "provider-b/model-backup",
                pacingClass: "judgment",
                capability: "text-only",
              },
            },
            agentOverrides: {},
          },
        },
        preferenceChain: { base: "base", fallbacks: ["backup"], order: ["base", "backup"] },
      },
    };
    const { createProductionPeakWatch } = await import("../../packages/cli/src/production");
    const watch = createProductionPeakWatch({
      store,
      nowMs: () => nowMs,
      newFenceToken: () => "fence-gh421-tc40",
      readProfiles: () => profiles,
    });
    try {
      const quotaRecord = createProviderObservationRecord({
        providerName: "provider-a",
        observedAtMs: nowMs,
        source: "test",
        condition: "quota-exhausted",
        limits: [{ type: "TOKENS_LIMIT", percentage: 100, resetEpochMs: resetMs }],
      });
      const persistedQuota = persistProviderObservation({
        store,
        fenceToken: "seed-observation-a",
        record: quotaRecord,
      });
      expect(persistedQuota.ok).toBe(true);
      const balanceRecord = createProviderObservationRecord({
        providerName: "provider-b",
        observedAtMs: nowMs,
        source: "test",
        condition: "quota-exhausted",
        limits: [],
        balance: 1,
        floor: 5,
      });
      const persistedBalance = persistProviderObservation({
        store,
        fenceToken: "seed-observation-b",
        record: balanceRecord,
      });
      expect(persistedBalance.ok).toBe(true);
      const park = createParkRecord({
        subjectKind: "provider",
        subjectName: "provider-c",
        cause: "budget-exhausted",
        conditions: ["budget-exhausted"],
        createdAtMs: nowMs,
        expiresAtMs: nowMs + 60_000,
        evidence: { failureClass: "below-floor:top-up" },
      });
      const persistedPark = persistProviderResolution({
        store,
        fenceToken: "seed-provider-park",
        nowMs,
        parks: [park],
        announcements: [],
      });
      expect(persistedPark.ok).toBe(true);
      expect(watch.conditionsFor({ profile: "base", provider: "provider-a", nowMs })).toEqual({
        kind: "quota-exhausted",
        resetAt: new Date(resetMs).toISOString(),
      });
      expect(watch.conditionsFor({ profile: "base", provider: "provider-b", nowMs })).toEqual({
        kind: "balance-below-floor",
        topUp: "below-floor:top-up",
      });
      expect(watch.conditionsFor({ profile: "base", provider: "provider-c", nowMs })).toEqual({
        kind: "balance-below-floor",
        topUp: "below-floor:top-up",
      });
      expect(watch.availabilityFor("base", "provider-a")).toBe(false);
      expect(watch.availabilityFor("base", "provider-b")).toBe(false);
      expect(watch.availabilityFor("base", "provider-c")).toBe(false);
      expect(watch.availabilityFor("base", "provider-clear")).toBe(true);
      expect(watch.seatsForProfile("base")).toEqual([
        { seat: "pm", provider: "provider-a", model: "provider-a/model-large", profile: "base" },
      ]);
      expect(watch.providersForProfile("base")).toEqual(["provider-a", "provider-b"]);

      const future = new Date(nowMs + 600_000).toISOString();
      const past = new Date(nowMs - 60_000).toISOString();
      seedQueuePark(store, { ref: "GH-741", cause: "peak-window", until: future }, 1);
      seedQueuePark(store, { ref: "GH-742", cause: "balance-below-floor" }, 2);
      seedQueuePark(store, { ref: "GH-743", cause: "peak-window", until: past }, 3);
      seedQueuePark(store, { ref: "GH-744", cause: "quota-exhausted", until: future }, 4);
      expect(watch.unexpiredStandingPark("GH-741")).toEqual({
        cause: "peak-window",
        until: future,
      });
      expect(watch.unexpiredStandingPark("GH-742")).toEqual({ cause: "balance-below-floor" });
      expect(watch.unexpiredStandingPark("GH-743")).toBeUndefined();
      expect(watch.unexpiredStandingPark("GH-744")).toEqual({
        cause: "quota-exhausted",
        until: future,
      });
      const parked = [...watch.parkedRefs()].sort();
      expect(parked).toEqual(["GH-741", "GH-742", "GH-744"]);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the daemon watch runs in supervise-only mode and production mounts supervision.peakPause", async () => {
    const source = readFileSync(join(process.cwd(), "packages/cli/src/production.ts"), "utf8");
    expect(source).toContain("supervision:");
    expect(source).toContain("peakPause:");
    expect(source).toContain("conditionsFor: productionPeakWatch.conditionsFor");
    expect(source).toContain("availabilityFor: productionPeakWatch.availabilityFor");
    expect(source).toContain("seatsForProfile: productionPeakWatch.seatsForProfile");
    expect(source).toContain("providersForProfile: productionPeakWatch.providersForProfile");
    expect(source).toContain("seatSubstitute: productionPeakWatch.seatSubstitute");
    expect(source).toContain("appendPark: (record) => appendParkRecordWithPauseFrame(record)");

    const root = makeTempRoot("gh421-daemon-supervise-only");
    const { store } = openStore(makeIdentity(root));
    try {
      const nowMs = Date.parse("2026-11-12T06:30:00.000Z");
      const lane = shapeDaemonLane({
        ref: "GH-745",
        state: "delivering",
        harnessKind: "opencode",
        sessionId: "session-745",
        spawnOrdinal: 1,
        providerProfile: "delivery",
        recordedAt: new Date(nowMs).toISOString(),
      });
      expect(appendDaemonLane(store, "seed-daemon-lane", lane).ok).toBe(true);
      const parks: unknown[] = [];
      let claimed = 0;
      const result = await runSupervisionCycle({
        store,
        fenceToken: "fence-supervision",
        ports: {
          executor: {
            availability: () => ({ available: false, reason: "lane-executor-unavailable" }),
            start: async () => undefined,
            observe: async () => ({ observable: false, progress: "unknown", done: false }),
            collect: async () => ({ ok: false }),
            resume: async () => false,
          },
          nextAction: () => undefined,
          claim: () => {
            claimed += 1;
            return { ok: false as const, code: "queue.precondition.unmet" };
          },
          release: () => false,
          nowIso: () => new Date(nowMs).toISOString(),
          peakPause: {
            parkedRefs: () => [],
            rulesFor: (profile) => (profile === "delivery" ? SINGLE_WINDOW_RULES : undefined),
            nowMs: () => nowMs,
            nowIso: () => new Date(nowMs).toISOString(),
            stop: async () => "preserved" as const,
            appendPark: (record) => {
              parks.push(record);
              return true;
            },
            newEpisodeId: () => "episode-gh421-tc40",
            seatsForProfile: () => [
              { seat: "pm", provider: "coding-plan", model: "coding-plan/claude-opus" },
            ],
          },
        },
      });
      expect(result.mode).toBe("supervise-only");
      expect(claimed).toBe(0);
      expect(parks).toHaveLength(1);
      expect((parks[0] as { cause?: string } | undefined)?.cause).toBe("peak-window");
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("GH-421 TC-36 production profile context changes per spawn and switch", () => {
  test("a config change between spawns reaches the next spawn model", async () => {
    const root = makeHarnessHome("gh421-tc36-spawn");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    const configPath = join(
      checkout.directory,
      productionBrand.configDirectoryName,
      PROVIDER_PROFILES_CONFIG_FILE,
    );
    writeFileSync(configPath, PROVIDER_PROFILES_CONFIG);
    const harness = createProductionQueueHarness({
      label: "gh421-tc36-spawn",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
    });
    try {
      expect((await harness.run(["queue", "add", "GH-701", "--json"])).exitCode).toBe(0);
      await harness.run(["dispatch", "GH-701", "--json"]);
      const firstSpawn = harness.spawns.find(
        (spawn) => modelAfterFlag(spawn.args, "--model") !== undefined,
      );
      expect(firstSpawn).toBeDefined();
      expect(modelAfterFlag(firstSpawn?.args ?? [], "--model")).toBe("provider-a/model-large");
      const firstSpawnCount = harness.spawns.length;

      writeFileSync(
        configPath,
        PROVIDER_PROFILES_CONFIG.replace("provider-a/model-large", "provider-a/model-changed"),
      );
      expect((await harness.run(["queue", "add", "GH-702", "--json"])).exitCode).toBe(0);
      await harness.run(["dispatch", "GH-702", "--json"]);
      const secondSpawn = harness.spawns
        .slice(firstSpawnCount)
        .find((spawn) => modelAfterFlag(spawn.args, "--model") !== undefined);
      expect(secondSpawn).toBeDefined();
      expect(modelAfterFlag(secondSpawn?.args ?? [], "--model")).toBe("provider-a/model-changed");
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("a production seat switch resumes the same session on the substituted seat model", async () => {
    const switchConfig = `provider:
  defaultChain: default
  credentials:
    provider-a:
      sourceKey:
        style: literal
        name: PROVIDER_A_KEY
    provider-b:
      sourceKey:
        style: literal
        name: PROVIDER_B_KEY
  entries:
    provider-a:
      class: subscription
    provider-b:
      class: subscription
  chains:
    default:
      entries:
        - provider-a
        - provider-b
      allowPaidFallback: false
  profiles:
    tiers:
      build: {}
    profiles:
      base:
        tier: build
        providers:
          - provider-a
        peakWindows:
          graceSeconds: 5
          windows:
            - { timezone: UTC, startSecondsOfDay: 21600, endSecondsOfDay: 36000, multiplier: 2, bufferBeforeSeconds: 5, bufferAfterSeconds: 5 }
        seats:
          pm:
            model: provider-a/model-large
            pacingClass: judgment
            capability: text-only
      backup:
        tier: build
        providers:
          - provider-b
        seats:
          pm:
            model: provider-b/model-backup
            pacingClass: judgment
            capability: text-only
    preferenceChain:
      base: base
      fallbacks:
        - backup
lane:
  liveness-interval: 1000
  restart-budget: 3
  disable-worktrees: true
`;
    const root = makeHarnessHome("gh421-tc36-switch");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    writeFileSync(
      join(checkout.directory, productionBrand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      switchConfig,
    );
    const admissionMs = Date.parse("2026-11-12T05:59:50.000Z");
    let watchMs = Date.parse("2026-11-12T06:00:00.000Z");
    let cadenceWaits = 0;
    const harness = createProductionQueueHarness({
      label: "gh421-tc36-switch",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
      clock: {
        nowMs: () => admissionMs,
        nowIso: () => new Date(watchMs).toISOString(),
      },
      runCadenceWait: (cadenceMs) => {
        cadenceWaits += 1;
        if (cadenceWaits > 100) {
          throw new Error("GH-421 bounded cadence wait exceeded: the seat switch never landed");
        }
        watchMs += cadenceMs;
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      expect((await harness.run(["queue", "add", "GH-703", "--json"])).exitCode).toBe(0);
      await harness.run(["dispatch", "GH-703", "--json"]);
      const spawnModels = harness.spawns
        .map((spawn) => modelAfterFlag(spawn.args, "--model"))
        .filter((model): model is string => model !== undefined);
      expect(spawnModels).toContain("provider-a/model-large");
      expect(spawnModels).toContain("provider-b/model-backup");
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);
});

/* ------------------------------------------------------------------------- */
/* GH-421 TC-45 — production-world dispatch bindings and no-lane fallback     */
/* ------------------------------------------------------------------------- */

describe("GH-421 TC-45 production-world dispatch peak bindings and compose fallback", () => {
  const switchConfig = (extraLane = ""): string => `provider:
  defaultChain: default
  credentials:
    provider-a:
      sourceKey:
        style: literal
        name: PROVIDER_A_KEY
    provider-b:
      sourceKey:
        style: literal
        name: PROVIDER_B_KEY
  entries:
    provider-a:
      class: subscription
    provider-b:
      class: subscription
  chains:
    default:
      entries:
        - provider-a
        - provider-b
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
      backup:
        tier: build
        providers:
          - provider-b
        seats:
          pm:
            model: provider-b/model-backup
            pacingClass: judgment
            capability: text-only
    preferenceChain:
      base: base
      fallbacks:
        - backup
lane:
  liveness-interval: 1000
  restart-budget: 3
  disable-worktrees: true
${extraLane}`;

  test("dispatch conditionsFor observes a recorded quota condition and availabilityFor keeps the switch open while it persists", async () => {
    const root = makeHarnessHome("gh421-tc45-conditions");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    writeFileSync(
      join(checkout.directory, productionBrand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      switchConfig(),
    );
    const startMs = Date.parse("2026-11-12T05:59:50.000Z");
    let watchMs = startMs;
    let cadenceWaits = 0;
    const harness = createProductionQueueHarness({
      label: "gh421-tc45-conditions",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
      clock: {
        nowMs: () => startMs,
        nowIso: () => new Date(watchMs).toISOString(),
      },
      runCadenceWait: (cadenceMs) => {
        cadenceWaits += 1;
        if (cadenceWaits > 50) {
          throw new Error(
            "GH-421 bounded cadence wait exceeded: the substitute switch never landed",
          );
        }
        watchMs += cadenceMs;
        return { promise: Promise.resolve(), cancel: () => {} };
      },
    });
    try {
      const resetMs = startMs + 3_600_000;
      const quotaRecord = createProviderObservationRecord({
        providerName: "provider-a",
        observedAtMs: startMs,
        source: "test",
        condition: "quota-exhausted",
        limits: [{ type: "TOKENS_LIMIT", percentage: 100, resetEpochMs: resetMs }],
      });
      expect(
        persistProviderObservation({
          store: harness.store,
          fenceToken: "seed-tc45-obs",
          record: quotaRecord,
        }).ok,
      ).toBe(true);
      expect((await harness.run(["queue", "add", "GH-811", "--json"])).exitCode).toBe(0);
      await harness.run(["dispatch", "GH-811", "--json"]);
      const models = harness.spawns
        .map((spawn) => modelAfterFlag(spawn.args, "--model"))
        .filter((model): model is string => model !== undefined);
      expect(models).toContain("provider-a/model-large");
      expect(models).toContain("provider-b/model-backup");
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("dispatch availabilityFor keeps a carried open switch while the bound provider stays exhausted", async () => {
    const root = makeHarnessHome("gh421-tc45-availability");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    writeFileSync(
      join(checkout.directory, productionBrand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      switchConfig(),
    );
    const startMs = Date.parse("2026-11-12T05:59:50.000Z");
    const harness = createProductionQueueHarness({
      label: "gh421-tc45-availability",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
      processId: 4242,
      clock: { nowMs: () => startMs, nowIso: () => new Date(startMs).toISOString() },
    });
    try {
      const resetMs = startMs + 3_600_000;
      expect(
        persistProviderObservation({
          store: harness.store,
          fenceToken: "seed-tc45-avail-obs",
          record: createProviderObservationRecord({
            providerName: "provider-a",
            observedAtMs: startMs,
            source: "test",
            condition: "quota-exhausted",
            limits: [{ type: "TOKENS_LIMIT", percentage: 100, resetEpochMs: resetMs }],
          }),
        }).ok,
      ).toBe(true);
      expect((await harness.run(["queue", "add", "GH-822", "--json"])).exitCode).toBe(0);
      const repository = harness.ledgerEntries()[0]?.repository;
      expect(repository).toBeDefined();
      const seeded = appendDispatchLane(harness.store, "seed-tc45-lane", {
        schema: "delivery.dispatch.lane.v1",
        ref: "GH-822",
        repository: repository ?? "",
        attemptId: "attempt-seed-gh-822",
        sessionId: "session-seed-gh-822",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: new Date(startMs).toISOString() },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        providerProfile: "base",
        seatSwitches: [
          {
            switchId: "switch-seed-gh-822-pm",
            seat: "pm",
            fromProvider: "provider-a",
            fromModel: "provider-a/model-large",
            fromProfile: "base",
            toProvider: "provider-b",
            toModel: "provider-b/model-backup",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: new Date(startMs - 60_000).toISOString(),
          },
        ],
        recordedAt: new Date(startMs - 60_000).toISOString(),
      });
      expect(seeded.ok).toBe(true);
      await harness.run(["dispatch", "GH-822", "--json"]);
      // GH-421 RFIND-37 / TC-48: the carried open pm switch seeds the
      // invocation-start binding and the production seat-substitution overlay,
      // so the single spawn uses the substitute model with zero provider-a
      // calls while the switch stays open and the watch does not re-switch.
      expect(harness.spawns).toHaveLength(1);
      expect(
        harness.spawns
          .map((spawn) => modelAfterFlag(spawn.args, "--model"))
          .filter((model): model is string => model !== undefined),
      ).toEqual(["provider-b/model-backup"]);
      expect(
        harness.spawns.flatMap((spawn) => spawn.args).filter((arg) => arg.includes("provider-a")),
      ).toEqual([]);
      const lanesAfter = readDispatchLanes(harness.store);
      expect(lanesAfter.ok).toBe(true);
      if (!lanesAfter.ok) return;
      const latestLane = [...lanesAfter.records]
        .reverse()
        .find((record) => record.ref === "GH-822");
      // GH-421 RFIND-40: the lane-owner composition appends the invocation's
      // own records, so the latest lane record is the invocation's and not the
      // seeded lane; its attempt carries the effective substitute binding.
      expect(latestLane?.attemptId).not.toBe("attempt-seed-gh-822");
      expect(latestLane?.attemptId).toMatch(/^attempt-GH-822-/u);
      expect(latestLane?.state).toBe("terminal");
      expect(latestLane?.seatSwitches).toHaveLength(1);
      expect(latestLane?.seatSwitches?.[0]).toMatchObject({
        switchId: "switch-seed-gh-822-pm",
        seat: "pm",
        fromProvider: "provider-a",
        fromModel: "provider-a/model-large",
        toProvider: "provider-b",
        toModel: "provider-b/model-backup",
      });
      expect(latestLane?.seatSwitches?.[0]?.endedAt).toBeUndefined();
      const attemptsAfter = readDispatchAttempts(harness.store);
      expect(attemptsAfter.ok).toBe(true);
      if (!attemptsAfter.ok) return;
      const latestAttempt = attemptsAfter.records.at(-1);
      expect(latestAttempt?.ref).toBe("GH-822");
      expect(latestAttempt?.binding?.resolvedModel).toBe("provider-b/model-backup");
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("TC-51 a clear carried switch returns the production spawn, attempt and lane record to the bound binding", async () => {
    const root = makeHarnessHome("gh421-tc51-clear");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    writeFileSync(
      join(checkout.directory, productionBrand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      switchConfig(),
    );
    const startMs = Date.parse("2026-11-12T05:59:50.000Z");
    const harness = createProductionQueueHarness({
      label: "gh421-tc51-clear",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
      processId: 4242,
      clock: { nowMs: () => startMs, nowIso: () => new Date(startMs).toISOString() },
    });
    try {
      expect((await harness.run(["queue", "add", "GH-823", "--json"])).exitCode).toBe(0);
      const repository = harness.ledgerEntries()[0]?.repository;
      expect(repository).toBeDefined();
      const seeded = appendDispatchLane(harness.store, "seed-tc51-lane", {
        schema: "delivery.dispatch.lane.v1",
        ref: "GH-823",
        repository: repository ?? "",
        attemptId: "attempt-seed-gh-823",
        sessionId: "session-seed-gh-823",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: new Date(startMs).toISOString() },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        providerProfile: "base",
        seatSwitches: [
          {
            switchId: "switch-seed-gh-823-pm",
            seat: "pm",
            fromProvider: "provider-a",
            fromModel: "provider-a/model-large",
            fromProfile: "base",
            toProvider: "provider-b",
            toModel: "provider-b/model-backup",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: new Date(startMs - 60_000).toISOString(),
          },
        ],
        recordedAt: new Date(startMs - 60_000).toISOString(),
      });
      expect(seeded.ok).toBe(true);
      await harness.run(["dispatch", "GH-823", "--json"]);
      // GH-421 RFIND-39 / TC-51: with provider-a clear, the boundary closes the
      // carried switch and returns the spawn, attempt and lane record to the
      // bound binding instead of the frozen overlaid substitute.
      expect(harness.spawns).toHaveLength(1);
      expect(
        harness.spawns
          .map((spawn) => modelAfterFlag(spawn.args, "--model"))
          .filter((model): model is string => model !== undefined),
      ).toEqual(["provider-a/model-large"]);
      const attemptsAfter = readDispatchAttempts(harness.store);
      expect(attemptsAfter.ok).toBe(true);
      if (!attemptsAfter.ok) return;
      const latestAttempt = attemptsAfter.records.at(-1);
      expect(latestAttempt?.ref).toBe("GH-823");
      expect(latestAttempt?.binding?.resolvedModel).toBe("provider-a/model-large");
      const lanesAfter = readDispatchLanes(harness.store);
      expect(lanesAfter.ok).toBe(true);
      if (!lanesAfter.ok) return;
      const latestLane = [...lanesAfter.records]
        .reverse()
        .find((record) => record.ref === "GH-823");
      expect(latestLane?.attemptId).not.toBe("attempt-seed-gh-823");
      expect(latestLane?.attemptId).toMatch(/^attempt-GH-823-/u);
      expect(latestLane?.state).toBe("terminal");
      expect(latestLane?.seatSwitches).toHaveLength(1);
      expect(latestLane?.seatSwitches?.[0]).toMatchObject({
        switchId: "switch-seed-gh-823-pm",
        seat: "pm",
        fromProvider: "provider-a",
        fromModel: "provider-a/model-large",
        toProvider: "provider-b",
        toModel: "provider-b/model-backup",
      });
      expect(latestLane?.seatSwitches?.[0]?.endedAt).toBeDefined();
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("TC-51 a fromModel-absent clear carried switch records the production bound binding", async () => {
    const root = makeHarnessHome("gh421-tc51-absent");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    writeFileSync(
      join(checkout.directory, productionBrand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      switchConfig(),
    );
    const startMs = Date.parse("2026-11-12T05:59:50.000Z");
    const harness = createProductionQueueHarness({
      label: "gh421-tc51-absent",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
      processId: 4242,
      clock: { nowMs: () => startMs, nowIso: () => new Date(startMs).toISOString() },
    });
    try {
      expect((await harness.run(["queue", "add", "GH-824", "--json"])).exitCode).toBe(0);
      const repository = harness.ledgerEntries()[0]?.repository;
      expect(repository).toBeDefined();
      const seeded = appendDispatchLane(harness.store, "seed-tc51-absent-lane", {
        schema: "delivery.dispatch.lane.v1",
        ref: "GH-824",
        repository: repository ?? "",
        attemptId: "attempt-seed-gh-824",
        sessionId: "session-seed-gh-824",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: new Date(startMs).toISOString() },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        providerProfile: "base",
        seatSwitches: [
          {
            switchId: "switch-seed-gh-824-pm",
            seat: "pm",
            fromProvider: "provider-a",
            fromProfile: "base",
            toProvider: "provider-b",
            toModel: "provider-b/model-backup",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: new Date(startMs - 60_000).toISOString(),
          },
        ],
        recordedAt: new Date(startMs - 60_000).toISOString(),
      });
      expect(seeded.ok).toBe(true);
      await harness.run(["dispatch", "GH-824", "--json"]);
      expect(harness.spawns).toHaveLength(1);
      expect(
        harness.spawns
          .map((spawn) => modelAfterFlag(spawn.args, "--model"))
          .filter((model): model is string => model !== undefined),
      ).toEqual(["provider-a/model-large"]);
      const attemptsAfter = readDispatchAttempts(harness.store);
      expect(attemptsAfter.ok).toBe(true);
      if (!attemptsAfter.ok) return;
      const latestAttempt = attemptsAfter.records.at(-1);
      expect(latestAttempt?.ref).toBe("GH-824");
      expect(latestAttempt?.binding?.resolvedModel).toBe("provider-a/model-large");
      const lanesAfter = readDispatchLanes(harness.store);
      expect(lanesAfter.ok).toBe(true);
      if (!lanesAfter.ok) return;
      const latestLane = [...lanesAfter.records]
        .reverse()
        .find((record) => record.ref === "GH-824");
      expect(latestLane?.attemptId).not.toBe("attempt-seed-gh-824");
      expect(latestLane?.seatSwitches?.[0]?.endedAt).toBeDefined();
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("TC-52 harnessBinding keeps the bound binding while a prior dispatch's seat overlay is active", async () => {
    const root = makeHarnessHome("gh421-tc52-overlay");
    const checkout = makeCheckout(root, "checkout", ORIGIN);
    writeFileSync(
      join(checkout.directory, productionBrand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
      switchConfig(),
    );
    const startMs = Date.parse("2026-11-12T05:59:50.000Z");
    let now = startMs;
    const harness = createProductionQueueHarness({
      label: "gh421-tc52-overlay",
      workingDirectory: checkout.directory,
      originUrl: ORIGIN,
      processId: 4242,
      clock: { nowMs: () => now, nowIso: () => new Date(now).toISOString() },
    });
    try {
      const resetMs = startMs + 3_600_000;
      expect(
        persistProviderObservation({
          store: harness.store,
          fenceToken: "seed-tc52-quota-obs",
          record: createProviderObservationRecord({
            providerName: "provider-a",
            observedAtMs: startMs,
            source: "test",
            condition: "quota-exhausted",
            limits: [{ type: "TOKENS_LIMIT", percentage: 100, resetEpochMs: resetMs }],
          }),
        }).ok,
      ).toBe(true);
      expect((await harness.run(["queue", "add", "GH-825", "--json"])).exitCode).toBe(0);
      const repository = harness.ledgerEntries()[0]?.repository;
      expect(repository).toBeDefined();
      const seeded = appendDispatchLane(harness.store, "seed-tc52-lane", {
        schema: "delivery.dispatch.lane.v1",
        ref: "GH-825",
        repository: repository ?? "",
        attemptId: "attempt-seed-gh-825",
        sessionId: "session-seed-gh-825",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: new Date(startMs).toISOString() },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        providerProfile: "base",
        seatSwitches: [
          {
            switchId: "switch-seed-gh-825-pm",
            seat: "pm",
            fromProvider: "provider-a",
            fromModel: "provider-a/model-large",
            fromProfile: "base",
            toProvider: "provider-b",
            toModel: "provider-b/model-backup",
            toProfile: "backup",
            cause: "quota-exhausted",
            switchedAt: new Date(startMs - 60_000).toISOString(),
          },
        ],
        recordedAt: new Date(startMs - 60_000).toISOString(),
      });
      expect(seeded.ok).toBe(true);
      await harness.run(["dispatch", "GH-825", "--json"]);
      // The carried open pm switch seeds the seat-substitution overlay; the
      // exhausted bound provider keeps the switch open at dispatch end, so the
      // overlay stays active for the next dispatch in the same composition.
      expect(harness.spawns).toHaveLength(1);
      expect(
        harness.spawns
          .map((spawn) => modelAfterFlag(spawn.args, "--model"))
          .filter((model): model is string => model !== undefined),
      ).toEqual(["provider-b/model-backup"]);
      const firstLanes = readDispatchLanes(harness.store);
      expect(firstLanes.ok).toBe(true);
      if (!firstLanes.ok) return;
      const firstLane = [...firstLanes.records].reverse().find((record) => record.ref === "GH-825");
      expect(firstLane?.seatSwitches?.[0]?.endedAt).toBeUndefined();

      // Clear provider-a before the second dispatch, whose own lane carries no
      // switch: its harnessBinding runs while the prior overlay is still active.
      now = startMs + 1_000;
      expect(
        persistProviderObservation({
          store: harness.store,
          fenceToken: "seed-tc52-clear-obs",
          record: createProviderObservationRecord({
            providerName: "provider-a",
            observedAtMs: now,
            source: "test",
            condition: "clear",
            limits: [],
          }),
        }).ok,
      ).toBe(true);
      expect((await harness.run(["queue", "add", "GH-826", "--json"])).exitCode).toBe(0);
      const spawnsBeforeSecond = harness.spawns.length;
      await harness.run(["dispatch", "GH-826", "--json"]);
      const secondModels = harness.spawns
        .slice(spawnsBeforeSecond)
        .map((spawn) => modelAfterFlag(spawn.args, "--model"))
        .filter((model): model is string => model !== undefined);
      expect(secondModels).toEqual(["provider-a/model-large"]);
      expect(secondModels).not.toContain("provider-b/model-backup");
      const attemptsAfter = readDispatchAttempts(harness.store);
      expect(attemptsAfter.ok).toBe(true);
      if (!attemptsAfter.ok) return;
      const secondAttempt = [...attemptsAfter.records]
        .reverse()
        .find((attempt) => attempt.ref === "GH-826");
      expect(secondAttempt?.binding?.resolvedModel).toBe("provider-a/model-large");
      expect(secondAttempt?.binding?.resolvedModel).not.toBe("provider-b/model-backup");
    } finally {
      harness.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("daemon-compose no-lane fallback composes a supervise that runs one cycle and calls the watch ports", async () => {
    const harness = createMountHarness({ label: "gh421-tc45-compose" });
    try {
      const clock = createMountClock({
        manual: true,
        sleepAdvances: true,
        startIso: "2026-11-12T06:30:00.000Z",
      });
      const listeners = new Map<string, Set<() => void>>();
      const signalHost = {
        once: (event: "SIGINT" | "SIGTERM", listener: () => void) => {
          const set = listeners.get(event) ?? new Set();
          set.add(listener);
          listeners.set(event, set);
        },
        removeListener: (event: "SIGINT" | "SIGTERM", listener: () => void) => {
          listeners.get(event)?.delete(listener);
        },
      };
      const lanes = readDispatchLanes(harness.store);
      expect(lanes.ok).toBe(true);
      const stopped: string[] = [];
      const nowMs = Date.parse("2026-11-12T06:30:00.000Z");
      expect(
        appendDaemonLane(
          harness.store,
          "seed-tc45-compose",
          shapeDaemonLane({
            ref: "GH-745",
            state: "delivering",
            harnessKind: "opencode",
            sessionId: "session-745",
            spawnOrdinal: 1,
            providerProfile: "delivery",
            recordedAt: new Date(nowMs).toISOString(),
          }),
        ).ok,
      ).toBe(true);
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, {
          clock,
          signalHost,
          supervision: {
            nextAction: () => undefined,
            claim: () => ({ ok: false as const, code: "queue.precondition.unmet" }),
            release: () => false,
            peakPause: {
              parkedRefs: () => [],
              rulesFor: (profile: string) =>
                profile === "delivery" ? SINGLE_WINDOW_RULES : undefined,
              nowMs: () => nowMs,
              nowIso: () => new Date(nowMs).toISOString(),
              stop: async ({ ref }: { readonly ref: string }) => {
                stopped.push(ref);
                return "preserved" as const;
              },
              appendPark: () => true,
              newEpisodeId: () => "episode-tc45",
            },
          },
        }),
      );
      const started = runtime.start({ foreground: true });
      const settle = async (): Promise<void> => {
        for (let index = 0; index < 4; index += 1) await Promise.resolve();
      };
      await settle();
      clock.tick();
      await settle();
      expect(stopped).toEqual(["GH-745"]);
      for (const listener of [...(listeners.get("SIGTERM") ?? [])]) listener();
      await settle();
      clock.releaseAll();
      const result = await started;
      expect("data" in result).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
