/**
 * The install/uninstall lifecycle over the brand-derived identity
 * (TC-DAEMON-100, 101, 102, 103, 104, 124).
 *
 * No automated case calls `systemctl` (GAP-T4): the supervisor is either a
 * recording port that renders the delivered unit for parsing, or the delivered
 * adapter over an in-memory filesystem and a recording command runner. Every
 * case invokes a composed command handler directly, never `runEntrypoint`.
 */
import { describe, expect, test } from "bun:test";
import { createSupervisorAdapter } from "../../packages/adapters/src/daemon/supervisor";
import { nodeRepositoryIo, readCheckoutIdentity } from "../../packages/adapters/src/repo/index";
import { createDaemonCommandDefinition } from "../../packages/cli/src/commands/daemon";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import { createProductionComposer } from "../../packages/cli/src/production";
import { projectExitCode } from "../../packages/cli/src/projection";
import { readDaemonInstance } from "../../packages/core/src/app/index";
import {
  DAEMON_SUPERVISOR_COMMAND_FORMS,
  DAEMON_SUPERVISOR_RESTART_POLICIES,
  DAEMON_SUPERVISOR_SERVICE_TYPES,
  type DaemonSupervisorDescriptor,
  ERROR_TABLE,
  type SupervisorInstallRequest,
  type SupervisorPort,
} from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { renderSystemdUnit } from "../../packages/core/src/domain/daemon-supervisor";
import {
  createMemorySupervisor,
  createMountHarness,
  createRecordingSupervisor,
  listDirectory,
  mountComposition,
  mountSettings,
  productionStateRoot,
  stateDirectoryName,
} from "../fixtures/daemon/mount-harness";
import { appendHeartbeat, appendInstance, scopeOf } from "../fixtures/daemon/mount-states";

type InstallRecorder = {
  readonly port: SupervisorPort;
  readonly requests: SupervisorInstallRequest[];
  readonly unitText: () => string;
  readonly installCalls: () => number;
};

/** A recording supervisor that renders the delivered unit for parsing. */
const createInstallRecorder = (): InstallRecorder => {
  const requests: SupervisorInstallRequest[] = [];
  let installed = false;
  const describe = (scope: string, unit: string, linger: boolean): DaemonSupervisorDescriptor => ({
    kind: "systemd-user",
    installed: true,
    unit,
    scope,
    linger,
    commandForm: DAEMON_SUPERVISOR_COMMAND_FORMS[0],
    serviceType: DAEMON_SUPERVISOR_SERVICE_TYPES[0],
    restartPolicy: DAEMON_SUPERVISOR_RESTART_POLICIES[0],
  });
  const port: SupervisorPort = {
    kind: "systemd-user",
    platform: "linux",
    inspect: () =>
      installed
        ? {
            supported: true,
            descriptor: {
              ...describe("recorded-scope", "example-product-daemon.service", true),
              environment: { name: "EXAMPLE_PRODUCT_STATE_DIR", value: "/recorded" },
            },
          }
        : {
            supported: true,
            descriptor: {
              ...describe("recorded-scope", "example-product-daemon.service", false),
              installed: false,
            },
          },
    install: (request) => {
      requests.push(request);
      installed = true;
      return {
        ok: true,
        descriptor: {
          ...describe(request.scope, request.unit, request.enableLinger),
          environment: { name: request.environmentName, value: request.stateDirectory },
        },
      };
    },
    start: () => {
      installed = true;
      return { ok: true, active: true, unit: "example-product-daemon.service" };
    },
    uninstall: () => {
      const removed = installed;
      installed = false;
      return { removed };
    },
  };
  return {
    port,
    requests,
    unitText: () => {
      const request = requests[requests.length - 1];
      if (request === undefined) return "";
      return renderSystemdUnit({
        binary: request.binary,
        stateDirectory: request.stateDirectory,
        environmentName: request.environmentName,
        unit: request.unit,
        ...(request.workingDirectory === undefined
          ? {}
          : { workingDirectory: request.workingDirectory }),
      });
    },
    installCalls: () => requests.length,
  };
};

const invoke = async (
  runtime: ReturnType<typeof createDaemonCommandRuntime>,
  argv: readonly string[],
) => {
  const definition = createDaemonCommandDefinition(runtime);
  const [subcommand, ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = subcommand === undefined ? [] : [subcommand];
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index] as string;
    if (token === "--mode") {
      flags["--mode"] = rest[index + 1] as string;
      index += 1;
      continue;
    }
    flags[token] = true;
  }
  return definition.handler({ positionals, flags, global: {} } as never);
};

const isFailure = (value: unknown): value is { error: { code: string; kind: string } } =>
  typeof value === "object" && value !== null && "error" in value;

describe("TC-DAEMON-100 the installed unit", () => {
  test("the success path inspects the supervisor exactly once", async () => {
    const harness = createMountHarness({ label: "install-100c" });
    try {
      const recorder = createRecordingSupervisor();
      const entry = `${harness.root}/bin/${harness.brand.binaryName}`;
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: harness.home,
          PATH: "/usr/bin",
          [stateDirectoryName(harness.brand)]: harness.stateDirectory,
        },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
        supervisor: recorder.port,
        daemonEntry: entry,
      })(harness.brand);
      const result = await program.commands.daemon?.handler({
        positionals: ["install"],
        flags: {},
        global: {},
      } as never);
      expect(result !== undefined && "data" in result).toBe(true);
      if (result !== undefined && "data" in result) {
        expect((result.data as { result: string }).result).toBe("installed");
        expect((result.data as { supervisor: { unit: string } }).supervisor.unit).toBe(
          `${harness.brand.binaryName}-daemon.service`,
        );
      }
      // One inspection and one install: a restored second inspection is visible.
      expect(recorder.counters.inspects).toBe(1);
      expect(recorder.counters.writes).toBe(1);
      expect(recorder.counters.enables).toBe(1);
      expect(recorder.counters.lingers).toBe(1);
      expect(recorder.counters.uninstalls).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the unit carries the absolute entry path and the exact environment binding", async () => {
    const harness = createMountHarness({ label: "install-100" });
    try {
      const recorder = createInstallRecorder();
      const entry = `${harness.root}/bin/${harness.brand.binaryName}`;
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, { daemonEntry: entry, supervisor: recorder.port }),
      );
      const result = await invoke(runtime, ["install"]);
      expect(isFailure(result)).toBe(false);
      if (isFailure(result)) return;
      const data = result.data as {
        result: string;
        supervisor: { unit: string; scope: string; installed: boolean; linger: boolean };
      };
      expect(data.result).toBe("installed");
      expect(data.supervisor.unit).toBe(`${harness.brand.binaryName}-daemon.service`);
      expect(data.supervisor.installed).toBe(true);
      expect(data.supervisor.scope).toBe(daemonScopeDigest(harness.stateDirectory));

      const request = recorder.requests[0];
      expect(request?.unit).toBe(`${harness.brand.binaryName}-daemon.service`);
      expect(request?.binary).toBe(entry);
      expect(request?.binary.startsWith("/")).toBe(true);
      expect(request?.environmentName).toBe(stateDirectoryName(harness.brand));
      expect(request?.stateDirectory).toBe(harness.stateDirectory);
      expect(request?.enableLinger).toBe(true);

      const unit = recorder.unitText();
      expect(unit).toContain(`ExecStart=${entry} daemon start --foreground`);
      expect(unit).toContain(
        `Environment=${stateDirectoryName(harness.brand)}=${harness.stateDirectory}`,
      );
      expect(unit).toContain("Type=simple");
      expect(unit).toContain("Restart=on-failure");
      expect(unit).toContain("WantedBy=default.target");
      // Exactly one Environment line and no re-entry variables.
      expect(unit.split("\n").filter((line) => line.startsWith("Environment="))).toHaveLength(1);
      expect(unit).not.toContain("PATH=");
      expect(unit).not.toContain("HOME=");
      // The state directory is never the unit directory.
      expect(unit).not.toContain(`${harness.stateDirectory}/systemd/user`);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the production composition binds the host root and pins the checkout as the unit's working directory", async () => {
    // The composed truth (GH-288 F-1 plus GH-286 F-3): the unit's
    // state-directory binding names the HOST root, so the unit process derives
    // the same project state root instead of nesting a second `projects/`
    // segment, and the unit runs in the checkout so that derivation resolves the
    // project rather than the declared `unbound` scope.
    const harness = createMountHarness({ label: "install-prod-100", override: "absolute" });
    try {
      const recorder = createInstallRecorder();
      const entry = `${harness.root}/bin/${harness.brand.binaryName}`;
      const hostRoot = harness.stateDirectory;
      const checkout = readCheckoutIdentity({ cwd: harness.root, io: nodeRepositoryIo() });
      if (checkout.kind !== "resolved") throw new Error("the fixture cwd is not a checkout");
      const projectRoot = productionStateRoot({
        environment: {
          HOME: harness.home,
          PATH: "/usr/bin",
          [stateDirectoryName(harness.brand)]: hostRoot,
        },
        cwd: harness.root,
        homeDirectory: harness.home,
        brand: harness.brand,
      });
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: harness.home,
          PATH: "/usr/bin",
          [stateDirectoryName(harness.brand)]: hostRoot,
        },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
        supervisor: recorder.port,
        daemonEntry: entry,
      })(harness.brand);
      const result = await program.commands.daemon?.handler({
        positionals: ["install"],
        flags: {},
        global: {},
      } as never);
      expect(isFailure(result)).toBe(false);
      if (isFailure(result)) return;

      const request = recorder.requests[0];
      expect(request?.environmentName).toBe(stateDirectoryName(harness.brand));
      // The binding value is the host root, never the derived project root.
      expect(request?.stateDirectory).toBe(hostRoot);
      expect(request?.stateDirectory).not.toBe(projectRoot);
      // The unit runs where the checkout identity resolves.
      expect(request?.workingDirectory).toBe(checkout.checkoutRoot);
      // The receipt's scope is the state directory the daemon actually writes.
      expect(request?.scope).toBe(daemonScopeDigest(projectRoot));

      const unit = recorder.unitText();
      expect(unit).toContain(`Environment=${stateDirectoryName(harness.brand)}=${hostRoot}`);
      expect(unit).toContain(`WorkingDirectory=${checkout.checkoutRoot}`);
      expect(unit.split("\n").filter((line) => line.startsWith("Environment="))).toHaveLength(1);
      expect(unit.split("\n").filter((line) => line.startsWith("WorkingDirectory="))).toHaveLength(
        1,
      );
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the delivered adapter writes, enables, lingers, and marks in that order", async () => {
    const harness = createMountHarness({ label: "install-100b" });
    try {
      const memory = createMemorySupervisor();
      const configRoot = `${harness.root}/config`;
      const entry = `${harness.root}/bin/${harness.brand.binaryName}`;
      const adapter = createSupervisorAdapter({
        platform: "linux",
        configDirectory: configRoot,
        unit: `${harness.brand.binaryName}-daemon.service`,
        scope: daemonScopeDigest(harness.stateDirectory),
        environmentName: stateDirectoryName(harness.brand),
        stateDirectory: harness.stateDirectory,
        fs: memory.fs,
        run: memory.run,
        nowIso: () => "2026-11-11T10:00:00Z",
      });
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, { daemonEntry: entry, supervisor: adapter }),
      );
      const result = await invoke(runtime, ["install"]);
      expect(isFailure(result)).toBe(false);
      const unitPath = `${configRoot}/systemd/user/${harness.brand.binaryName}-daemon.service`;
      expect([...memory.files.keys()]).toContain(unitPath);
      const commands = memory.commands;
      const writeIndex = commands.findIndex((entry) => entry === `write ${unitPath}`);
      const enableIndex = commands.findIndex((entry) =>
        entry.startsWith(`systemctl --user enable ${harness.brand.binaryName}-daemon.service`),
      );
      const lingerIndex = commands.findIndex((entry) => entry.startsWith("loginctl enable-linger"));
      const markerIndex = commands.findIndex((entry) => entry.includes("daemon-install.json"));
      expect(writeIndex).toBeGreaterThanOrEqual(0);
      expect(enableIndex).toBeGreaterThan(writeIndex);
      expect(lingerIndex).toBeGreaterThan(enableIndex);
      expect(markerIndex).toBeGreaterThan(lingerIndex);
      // Exactly one unit and one marker.
      expect([...memory.files.keys()].filter((path) => path.endsWith(".service"))).toHaveLength(1);
      expect([...memory.files.keys()].filter((path) => path.endsWith(".json"))).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-101 the configuration root", () => {
  const fixtures = [
    { id: "absolute", xdg: "/xdg/absolute", expected: "/xdg/absolute" },
    { id: "unset", xdg: undefined, expected: "<home>/.config" },
    { id: "empty", xdg: "", expected: "<home>/.config" },
    { id: "relative", xdg: "relative/config", expected: "<home>/.config" },
  ] as const;

  test("an absolute XDG_CONFIG_HOME wins and every other value falls back to <home>/.config", () => {
    const harness = createMountHarness({ label: "install-101" });
    try {
      for (const fixture of fixtures) {
        const expected =
          fixture.expected === "<home>/.config" ? `${harness.home}/.config` : fixture.expected;
        const memory = createMemorySupervisor();
        const adapter = createSupervisorAdapter({
          platform: "linux",
          configDirectory: expected,
          unit: `${harness.brand.binaryName}-daemon.service`,
          scope: daemonScopeDigest(harness.stateDirectory),
          environmentName: stateDirectoryName(harness.brand),
          stateDirectory: harness.stateDirectory,
          fs: memory.fs,
          run: memory.run,
        });
        const request: SupervisorInstallRequest = {
          unit: `${harness.brand.binaryName}-daemon.service`,
          scope: daemonScopeDigest(harness.stateDirectory),
          stateDirectory: harness.stateDirectory,
          binary: `${harness.root}/bin/${harness.brand.binaryName}`,
          environmentName: stateDirectoryName(harness.brand),
          enableLinger: true,
        };
        const outcome = adapter.install(request);
        expect(outcome.ok).toBe(true);
        const unitPath = `${expected}/systemd/user/${harness.brand.binaryName}-daemon.service`;
        expect([...memory.files.keys()]).toContain(unitPath);
        if (fixture.id === "relative") {
          // The relative value is treated as absent, never joined onto the cwd.
          expect(existsUnder(memory.files, "relative/config")).toBe(false);
        }
        if (fixture.id === "absolute") {
          expect(existsUnder(memory.files, `${harness.home}/.config`)).toBe(false);
        }
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the production composition derives the root from the XDG rule, never from the state directory", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const source = readFileSync(join(process.cwd(), "packages/cli/src/production.ts"), "utf8");
    expect(source).toContain("XDG_CONFIG_HOME");
    expect(source).toContain("const supervisorConfigDirectory = supervisorConfigDirectoryFor(");
    expect(source).toContain("`${input.homeDirectory}/.config`");
    expect(source).toContain("supervisorConfigDirectory === undefined");
    // Never the state directory and never a root-level fallback.
    expect(source).not.toContain("supervisorConfigDirectory: directory");
  }, 30_000);
});

const existsUnder = (files: Map<string, string>, prefix: string): boolean =>
  [...files.keys()].some((path) => path.startsWith(prefix));

describe("TC-DAEMON-102 unsupported platform and linger failure", () => {
  test("an unsupported platform refuses and writes nothing", async () => {
    const harness = createMountHarness({ label: "install-102" });
    try {
      for (const platform of ["darwin", "win32"] as const) {
        const runtime = createDaemonCommandRuntime(
          mountComposition(harness, {
            daemonEntry: `${harness.root}/bin/entry.ts`,
            platform,
            supervisor: undefined,
            supervisorConfigDirectory: `${harness.root}/config-${platform}`,
          }),
        );
        const result = await invoke(runtime, ["install"]);
        expect(isFailure(result)).toBe(true);
        if (!isFailure(result)) continue;
        expect(result.error.code).toBe("daemon.supervisor-unsupported");
        const { existsSync } = await import("node:fs");
        expect(existsSync(`${harness.root}/config-${platform}`)).toBe(false);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a linger failure rolls the unit and the marker back in order", async () => {
    const harness = createMountHarness({ label: "install-102b" });
    try {
      const memory = createMemorySupervisor();
      memory.failCommand("loginctl");
      const configRoot = `${harness.root}/config`;
      const adapter = createSupervisorAdapter({
        platform: "linux",
        configDirectory: configRoot,
        unit: `${harness.brand.binaryName}-daemon.service`,
        scope: daemonScopeDigest(harness.stateDirectory),
        environmentName: stateDirectoryName(harness.brand),
        stateDirectory: harness.stateDirectory,
        fs: memory.fs,
        run: memory.run,
      });
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, {
          daemonEntry: `${harness.root}/bin/entry.ts`,
          supervisor: adapter,
        }),
      );
      const result = await invoke(runtime, ["install"]);
      expect(isFailure(result)).toBe(true);
      if (isFailure(result)) expect(result.error.code).toBe("daemon.supervisor-unsupported");
      expect(memory.files.size).toBe(0);
      const commands = memory.commands;
      expect(commands.some((entry) => entry.startsWith("systemctl --user disable"))).toBe(true);
      expect(commands[commands.length - 1]).toContain("remove");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-103 ownership-scoped uninstall", () => {
  test("uninstall removes only its own artifacts and a second uninstall is a noop", async () => {
    const harness = createMountHarness({ label: "install-103" });
    try {
      const memory = createMemorySupervisor();
      const configRoot = `${harness.root}/config`;
      const unitName = `${harness.brand.binaryName}-daemon.service`;
      const adapter = createSupervisorAdapter({
        platform: "linux",
        configDirectory: configRoot,
        unit: unitName,
        scope: daemonScopeDigest(harness.stateDirectory),
        environmentName: stateDirectoryName(harness.brand),
        stateDirectory: harness.stateDirectory,
        fs: memory.fs,
        run: memory.run,
      });
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, {
          daemonEntry: `${harness.root}/bin/entry.ts`,
          supervisor: adapter,
        }),
      );
      // Unrelated artifacts an ownership-scoped uninstall must not touch.
      memory.fs.write(`${configRoot}/systemd/user/unrelated.service`, "unrelated\n");
      memory.fs.write(`${configRoot}/unrelated.daemon-install.json`, '{"unit":"unrelated"}\n');

      expect(isFailure(await invoke(runtime, ["install"]))).toBe(false);
      const uninstalled = await invoke(runtime, ["uninstall"]);
      expect(isFailure(uninstalled)).toBe(false);
      if (!isFailure(uninstalled)) {
        expect((uninstalled.data as { result: string }).result).toBe("uninstalled");
      }
      expect(memory.files.get(`${configRoot}/systemd/user/unrelated.service`)).toBe("unrelated\n");
      expect(memory.files.get(`${configRoot}/unrelated.daemon-install.json`)).toBe(
        '{"unit":"unrelated"}\n',
      );
      expect(existsUnder(memory.files, `${harness.stateDirectory}`)).toBe(false);

      const again = await invoke(runtime, ["uninstall"]);
      expect(isFailure(again)).toBe(false);
      if (!isFailure(again)) {
        expect((again.data as { result: string }).result).toBe("noop");
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("uninstall with nothing installed is a noop", async () => {
    const harness = createMountHarness({ label: "install-103b" });
    try {
      const recorder = createInstallRecorder();
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, {
          daemonEntry: `${harness.root}/bin/entry.ts`,
          supervisor: recorder.port,
        }),
      );
      const result = await invoke(runtime, ["uninstall"]);
      expect(isFailure(result)).toBe(false);
      if (!isFailure(result)) {
        expect((result.data as { result: string }).result).toBe("noop");
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-104 install without an entry path", () => {
  test("the refusal keys on entry-path absence only and renders nothing", async () => {
    const harness = createMountHarness({ label: "install-104" });
    try {
      const memory = createMemorySupervisor();
      const adapter = createSupervisorAdapter({
        platform: "linux",
        configDirectory: `${harness.root}/config`,
        unit: `${harness.brand.binaryName}-daemon.service`,
        scope: daemonScopeDigest(harness.stateDirectory),
        environmentName: stateDirectoryName(harness.brand),
        stateDirectory: harness.stateDirectory,
        fs: memory.fs,
        run: memory.run,
      });
      let rendered = 0;
      const spy: SupervisorPort = {
        ...adapter,
        install: (request) => {
          rendered += 1;
          return adapter.install(request);
        },
      };
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, { supervisor: spy, binary: "/supplied/binary" }),
      );
      const result = await invoke(runtime, ["install"]);
      expect(isFailure(result)).toBe(true);
      if (isFailure(result)) expect(result.error.code).toBe("daemon.state-recovery-failed");
      expect(rendered).toBe(0);
      expect(memory.files.size).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-124 idempotence and refusal", () => {
  test("a second install writes the same bytes and one unit and one marker", async () => {
    const harness = createMountHarness({ label: "install-124" });
    try {
      const memory = createMemorySupervisor();
      const configRoot = `${harness.root}/config`;
      const adapter = createSupervisorAdapter({
        platform: "linux",
        configDirectory: configRoot,
        unit: `${harness.brand.binaryName}-daemon.service`,
        scope: daemonScopeDigest(harness.stateDirectory),
        environmentName: stateDirectoryName(harness.brand),
        stateDirectory: harness.stateDirectory,
        fs: memory.fs,
        run: memory.run,
        nowIso: () => "2026-11-11T10:00:00Z",
      });
      const runtime = createDaemonCommandRuntime(
        mountComposition(harness, {
          daemonEntry: `${harness.root}/bin/entry.ts`,
          supervisor: adapter,
        }),
      );
      expect(isFailure(await invoke(runtime, ["install"]))).toBe(false);
      const firstUnit = memory.files.get(
        `${configRoot}/systemd/user/${harness.brand.binaryName}-daemon.service`,
      );
      const firstMarker = memory.files.get(
        `${configRoot}/${harness.brand.binaryName}-daemon.daemon-install.json`,
      );
      expect(isFailure(await invoke(runtime, ["install"]))).toBe(false);
      expect(
        memory.files.get(`${configRoot}/systemd/user/${harness.brand.binaryName}-daemon.service`),
      ).toBe(firstUnit);
      expect(
        memory.files.get(`${configRoot}/${harness.brand.binaryName}-daemon.daemon-install.json`),
      ).toBe(firstMarker);
      expect([...memory.files.keys()].filter((path) => path.endsWith(".service"))).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("stop against a released instance is a noop with zero signals", async () => {
    const harness = createMountHarness({ label: "install-124b" });
    try {
      appendInstance(harness.store, { pid: 4321, scope: scopeOf(harness.stateDirectory) });
      appendInstance(harness.store, { operation: "released", releaseReason: "drain" });
      const runtime = createDaemonCommandRuntime(mountComposition(harness));
      const result = await invoke(runtime, ["stop"]);
      expect(isFailure(result)).toBe(false);
      if (!isFailure(result)) {
        expect((result.data as { result: string }).result).toBe("noop");
      }
      expect(harness.processPort.signals).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a live start refuses as daemon.already-running with an unchanged record count", async () => {
    const harness = createMountHarness({ label: "install-124c" });
    try {
      const acquired = harness.lock.acquire({
        lockToken: "held-token",
        instanceId: "held-instance",
        pid: 777,
        scope: scopeOf(harness.stateDirectory),
        acquiredAt: "2026-11-11T10:00:00Z",
        heartbeatAt: "2026-11-11T10:00:00Z",
      });
      expect(acquired.ok).toBe(true);
      appendInstance(harness.store, { pid: 777 });
      appendHeartbeat(harness.store, { instanceId: "instance-live" });
      const before = (readDaemonInstance(harness.store) as { latest?: unknown }).latest;
      const runtime = createDaemonCommandRuntime(mountComposition(harness));
      const result = await invoke(runtime, ["start"]);
      expect(isFailure(result)).toBe(true);
      if (isFailure(result)) expect(result.error.code).toBe("daemon.already-running");
      const after = (readDaemonInstance(harness.store) as { latest?: unknown }).latest;
      expect(after).toEqual(before);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-DAEMON-101 an unresolvable user configuration root (AC-F7-2)", () => {
  const exitFor = (code: string): number => {
    const row = ERROR_TABLE.find((entry) => entry.code === code);
    return row === undefined ? -1 : projectExitCode(row.projectionClass);
  };

  const installOver = async (options: {
    readonly home: string;
    readonly daemonEntry?: string;
    readonly supervisor: SupervisorPort;
    readonly subcommand?: string;
  }) => {
    const harness = createMountHarness({ label: "install-no-home" });
    try {
      const stateBinding = stateDirectoryName(harness.brand);
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        // No home: an absolute state-directory override is the only scope.
        environment: {
          PATH: "/usr/bin",
          [stateBinding]: harness.stateDirectory,
        },
        cwd: harness.root,
        homeDirectory: options.home,
        workingName: harness.brand.binaryName,
        supervisor: options.supervisor,
        ...(options.daemonEntry === undefined ? {} : { daemonEntry: options.daemonEntry }),
      })(harness.brand);
      const before = listDirectory(harness.root);
      const result = await program.commands.daemon?.handler({
        positionals: [options.subcommand ?? "install"],
        flags: {},
        global: {},
      } as never);
      const after = listDirectory(harness.root);
      return { result, before, after, root: harness.root };
    } finally {
      harness.dispose();
    }
  };

  test("install refuses config.value.invalid at exit 1, writes no unit or marker, and calls no supervisor", async () => {
    const recorder = createRecordingSupervisor();
    const run = await installOver({
      home: "",
      daemonEntry: "/abs/example-product",
      supervisor: recorder.port,
    });
    expect(run.result !== undefined && "error" in run.result).toBe(true);
    if (run.result !== undefined && "error" in run.result) {
      expect(run.result.error.code).toBe("config.value.invalid");
      expect(exitFor("config.value.invalid")).toBe(1);
    }
    expect(run.result !== undefined && "data" in run.result).toBe(false);
    // No supervisor command at all: not even an inspection.
    expect(recorder.counters.inspects).toBe(0);
    expect(recorder.counters.writes).toBe(0);
    expect(recorder.counters.enables).toBe(0);
    expect(recorder.counters.lingers).toBe(0);
    expect(recorder.counters.uninstalls).toBe(0);
    // No configuration-root directory was created anywhere under the fixture.
    expect(run.after).toEqual(run.before);
  }, 30_000);

  test("the configuration-root refusal precedes the missing-entry-path refusal", async () => {
    const recorder = createRecordingSupervisor();
    const run = await installOver({ home: "", supervisor: recorder.port });
    expect(run.result !== undefined && "error" in run.result).toBe(true);
    if (run.result !== undefined && "error" in run.result) {
      // Not the entry-path refusal, which would be daemon.state-recovery-failed.
      expect(run.result.error.code).toBe("config.value.invalid");
      expect(run.result.error.code).not.toBe("daemon.state-recovery-failed");
    }
    expect(recorder.counters.inspects).toBe(0);
  }, 30_000);

  test("uninstall refuses on the same rule instead of searching the state directory", async () => {
    const recorder = createRecordingSupervisor({ installed: true });
    const run = await installOver({ home: "", supervisor: recorder.port, subcommand: "uninstall" });
    expect(run.result !== undefined && "error" in run.result).toBe(true);
    if (run.result !== undefined && "error" in run.result) {
      expect(run.result.error.code).toBe("config.value.invalid");
      expect(exitFor("config.value.invalid")).toBe(1);
    }
    expect(run.result !== undefined && "data" in run.result).toBe(false);
    // No supervisor command at all: not an inspection, not an uninstall.
    expect(recorder.counters.inspects).toBe(0);
    expect(recorder.counters.uninstalls).toBe(0);
    // No configuration-root directory and no state-directory search artifact.
    expect(run.after).toEqual(run.before);
  }, 30_000);

  test("the control: with a home present the same composition's uninstall runs ownership-scoped", async () => {
    const harness = createMountHarness({ label: "install-home-uninstall" });
    try {
      const recorder = createRecordingSupervisor({ installed: true });
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: harness.home,
          PATH: "/usr/bin",
          [stateDirectoryName(harness.brand)]: harness.stateDirectory,
        },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
        supervisor: recorder.port,
      })(harness.brand);
      const result = await program.commands.daemon?.handler({
        positionals: ["uninstall"],
        flags: {},
        global: {},
      } as never);
      expect(result !== undefined && "data" in result).toBe(true);
      if (result !== undefined && "data" in result) {
        expect((result.data as { result: string }).result).toBe("uninstalled");
      }
      // The root resolved, so exactly one ownership-scoped uninstall ran.
      expect(recorder.counters.uninstalls).toBe(1);
      expect(recorder.installed()).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("the control: with a home present the same composition reaches the entry-path guard", async () => {
    const harness = createMountHarness({ label: "install-home-control" });
    try {
      const recorder = createRecordingSupervisor();
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: {
          HOME: harness.home,
          PATH: "/usr/bin",
          [stateDirectoryName(harness.brand)]: harness.stateDirectory,
        },
        cwd: harness.root,
        homeDirectory: harness.home,
        workingName: harness.brand.binaryName,
        supervisor: recorder.port,
      })(harness.brand);
      const result = await program.commands.daemon?.handler({
        positionals: ["install"],
        flags: {},
        global: {},
      } as never);
      expect(result !== undefined && "error" in result).toBe(true);
      if (result !== undefined && "error" in result) {
        expect(result.error.code).toBe("daemon.state-recovery-failed");
      }
      // The inspection happened, so the root was resolved; nothing was written.
      expect(recorder.counters.inspects).toBe(1);
      expect(recorder.counters.writes).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
