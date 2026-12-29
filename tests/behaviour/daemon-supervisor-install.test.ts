/**
 * TC-INSTALL-001..007 — the systemd user unit, linger, idempotent install,
 * rollback, ownership-scoped uninstall, unsupported platforms, and residency.
 */
import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  absentSupervisorDescriptor,
  createSupervisorAdapter,
} from "../../packages/adapters/src/daemon/supervisor";
import { createDaemonCommandRuntime } from "../../packages/cli/src/daemon-compose";
import {
  installSupervisor,
  uninstallSupervisor,
} from "../../packages/core/src/app/daemon-supervisor";
import { readDaemonInstance, readDaemonLanes } from "../../packages/core/src/app/index";
import { renderStateServiceUnit } from "../../packages/core/src/app/state-service-supervisor";
import type { DaemonClockPort, DaemonSettings } from "../../packages/core/src/contracts/index";
import { renderSystemdUnit } from "../../packages/core/src/domain/daemon-supervisor";
import { createDaemonLockPort } from "../../packages/core/src/state/index";
import {
  createMemorySupervisor,
  createMountHarness,
  mountComposition,
  openMountStore,
  stateDirectoryName,
} from "../fixtures/daemon/mount-harness";
import { appendLane, scopeOf } from "../fixtures/daemon/mount-states";
import { createTestEdge, makeIdentity, openStore } from "../fixtures/state/harness";

const NOW = "2026-11-08T10:00:00Z";

const settings = (root: string): DaemonSettings => ({
  heartbeatIntervalMs: 5_000,
  heartbeatCycleMs: 60_000,
  lockStalenessMs: 30_000,
  pollIntervalMs: 60_000,
  watchPollIntervalMs: 5_000,
  responseTimeoutMs: 2_000,
  subscriptionBuffer: 256,
  frameMaxBytes: 65_536,
  reconcileMaxLanes: 200,
  transport: "unix",
  socketPath: `${root}/daemon.sock`,
});

const clock = (): DaemonClockPort => ({
  nowMs: () => Date.parse(NOW),
  nowIso: () => NOW,
  sleep: async () => undefined,
});

const temp = (): string => {
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  return mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh238-supervisor-"));
};

const adapter = (
  root: string,
  platform: "linux" | "darwin" | "win32" = "linux",
  runStatus = 0,
  scope = "0123456789abcdef",
) => {
  const commands: string[] = [];
  const adapterPort = createSupervisorAdapter({
    platform,
    configDirectory: root,
    unit: "ados.service",
    scope,
    environmentName: "ADOS_STATE_DIR",
    stateDirectory: "/srv/ados",
    nowIso: () => NOW,
    run: (command, args) => {
      commands.push(`${command} ${args.join(" ")}`.trim());
      return { status: command === "loginctl" ? runStatus : 0 };
    },
  });
  return { adapterPort, commands };
};

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as { readonly code?: string }).code === "EPERM";
  }
};

const repoTsUrl = (relativePath: string): string =>
  pathToFileURL(join(process.cwd(), relativePath)).href;

/**
 * The user-manager client environment under a scrubbed runner (PATH, HOME,
 * TMPDIR only): derive XDG_RUNTIME_DIR from the caller's uid when absent and
 * the session bus address from that runtime directory so systemctl --user can
 * reach the live manager without weakening a single assertion.
 */
const systemdUserEnvironment = (): Record<string, string> => {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined) environment[name] = value;
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  if (
    (environment.XDG_RUNTIME_DIR === undefined || environment.XDG_RUNTIME_DIR.length === 0) &&
    uid !== undefined
  ) {
    const candidate = `/run/user/${String(uid)}`;
    if (existsSync(candidate)) environment.XDG_RUNTIME_DIR = candidate;
  }
  const runtimeDirectory = environment.XDG_RUNTIME_DIR;
  if (
    (environment.DBUS_SESSION_BUS_ADDRESS === undefined ||
      environment.DBUS_SESSION_BUS_ADDRESS.length === 0) &&
    runtimeDirectory !== undefined
  ) {
    environment.DBUS_SESSION_BUS_ADDRESS = `unix:path=${runtimeDirectory}/bus`;
  }
  return environment;
};

/** The user configuration home holding the temporary unit under any HOME. */
const systemdConfigHome = (): string => {
  const configured = process.env.XDG_CONFIG_HOME;
  if (configured !== undefined && configured.length > 0) return configured;
  const home = process.env.HOME;
  const base = home !== undefined && home.length > 0 ? home : homedir();
  return join(base, ".config");
};

const SYSTEMD_USER_MANAGER_AVAILABLE = ((): boolean => {
  if (process.platform !== "linux") return false;
  const probe = spawnSync("systemctl", ["--user", "show", "--property=Version", "--value"], {
    encoding: "utf8",
    env: systemdUserEnvironment(),
  });
  return probe.error === undefined && probe.status === 0;
})();

/** The named skip reason when no usable systemd user manager exists. */
const SYSTEMD_USER_MANAGER_UNAVAILABLE = "systemd-user-manager-unavailable";

const waitFor = async <T>(
  probe: () => T | undefined,
  timeoutMs: number,
  label: string,
): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = probe();
    if (value !== undefined) return value;
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 50);
    });
  }
};

describe("GH-238 supervisor install", () => {
  test("the unit content is data-only, foreground, and scope-bound", () => {
    const unit = renderSystemdUnit({
      binary: "ados",
      stateDirectory: "/srv/ados",
      environmentName: "ADOS_STATE_DIR",
      unit: "ados.service",
    });
    expect(unit).toContain("ExecStart=ados daemon start --foreground");
    expect(unit).toContain("Type=simple");
    expect(unit).toContain("Restart=on-failure");
    expect(unit).toContain("Environment=ADOS_STATE_DIR=/srv/ados");
    expect(unit).not.toContain("--state-dir");
    expect(unit).not.toContain("lock-");
  }, 30_000);

  test("install enables linger, reports it, and is idempotent", () => {
    const root = temp();
    try {
      const { adapterPort, commands } = adapter(root);
      const first = installSupervisor(adapterPort, {
        unit: "ados.service",
        scope: "0123456789abcdef",
        stateDirectory: "/srv/ados",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        enableLinger: true,
      });
      expect(first.ok).toBe(true);
      if (first.ok) {
        expect(first.data.supervisor.installed).toBe(true);
        expect(first.data.supervisor.linger).toBe(true);
        expect(first.data.supervisor.commandForm).toBe("foreground");
      }
      const second = installSupervisor(adapterPort, {
        unit: "ados.service",
        scope: "0123456789abcdef",
        stateDirectory: "/srv/ados",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        enableLinger: true,
      });
      expect(second.ok).toBe(true);
      expect(commands).toContain("systemctl --user enable ados.service");
      expect(commands).toContain("loginctl enable-linger");
      expect(existsSync(join(root, "systemd/user/ados.service"))).toBe(true);
      const marker = readFileSync(join(root, "ados.daemon-install.json"), "utf8");
      expect(marker).toContain("delivery.daemon.install.v1");
      expect(marker).not.toContain("lock-");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a linger failure removes the unit and returns the unsupported identity", () => {
    const root = temp();
    try {
      const { adapterPort } = adapter(root, "linux", 1);
      const result = installSupervisor(adapterPort, {
        unit: "ados.service",
        scope: "0123456789abcdef",
        stateDirectory: "/srv/ados",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        enableLinger: true,
      });
      expect(result).toMatchObject({ ok: false, code: "daemon.supervisor-unsupported" });
      expect(existsSync(join(root, "systemd/user/ados.service"))).toBe(false);
      expect(existsSync(join(root, "ados.daemon-install.json"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("uninstall removes only what this installation created and noops when absent", () => {
    const root = temp();
    try {
      const { adapterPort } = adapter(root);
      expect(uninstallSupervisor(adapterPort, "ados.service")).toMatchObject({
        ok: true,
        data: { result: "noop" },
      });
      installSupervisor(adapterPort, {
        unit: "ados.service",
        scope: "0123456789abcdef",
        stateDirectory: "/srv/ados",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        enableLinger: true,
      });
      const removed = uninstallSupervisor(adapterPort, "ados.service");
      expect(removed).toMatchObject({ ok: true, data: { result: "uninstalled" } });
      expect(existsSync(join(root, "systemd/user/ados.service"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("unsupported platforms exit with daemon.supervisor-unsupported and write no unit", () => {
    for (const platform of ["darwin", "win32"] as const) {
      const root = temp();
      try {
        const { adapterPort } = adapter(root, platform);
        const result = installSupervisor(adapterPort, {
          unit: "ados.service",
          scope: "scope",
          stateDirectory: "/srv/ados",
          binary: "ados",
          environmentName: "ADOS_STATE_DIR",
          enableLinger: true,
        });
        expect(result).toMatchObject({ ok: false, code: "daemon.supervisor-unsupported" });
        expect(existsSync(join(root, "systemd/user/ados.service"))).toBe(false);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("two scopes install separate units and a wrong scope observes no daemon", () => {
    const first = temp();
    const second = temp();
    try {
      const a = adapter(first, "linux", 0, "scope-a");
      const b = adapter(second, "linux", 0, "scope-b");
      installSupervisor(a.adapterPort, {
        unit: "ados.service",
        scope: "scope-a",
        stateDirectory: "/srv/a",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        enableLinger: true,
      });
      installSupervisor(b.adapterPort, {
        unit: "ados.service",
        scope: "scope-b",
        stateDirectory: "/srv/b",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        enableLinger: true,
      });
      expect(a.adapterPort.inspect()).toMatchObject({
        supported: true,
        descriptor: { scope: "scope-a" },
      });
      expect(b.adapterPort.inspect()).toMatchObject({
        supported: true,
        descriptor: { scope: "scope-b" },
      });
      const absent = absentSupervisorDescriptor({
        platform: "linux",
        unit: "ados.service",
        scope: "other",
      });
      expect(absent.installed).toBe(false);
    } finally {
      rmSync(first, { recursive: true, force: true });
      rmSync(second, { recursive: true, force: true });
    }
  }, 30_000);

  test("residency: the installed command form is foreground, not spawn-and-return", () => {
    const root = temp();
    try {
      const descriptor = absentSupervisorDescriptor({
        platform: "linux",
        unit: "ados.service",
        scope: "scope",
      });
      expect(descriptor.commandForm).toBe("foreground");
      expect(
        renderSystemdUnit({
          binary: "ados",
          stateDirectory: "/srv/ados",
          environmentName: "ADOS_STATE_DIR",
          unit: "ados.service",
        }),
      ).toContain("--foreground");
      const spawnAndReturn = renderSystemdUnit({
        binary: "ados",
        stateDirectory: "/srv/ados",
        environmentName: "ADOS_STATE_DIR",
        unit: "ados.service",
      }).replace(" --foreground", "");
      expect(spawnAndReturn).not.toContain("--foreground");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("TC-16 characterization baseline: daemon unit keeps Type=simple, ExecStart and Restart=on-failure and the state-service unit stays KillMode=process with no unit dependency", () => {
    const daemonUnit = renderSystemdUnit({
      binary: "ados",
      stateDirectory: "/srv/ados",
      environmentName: "ADOS_STATE_DIR",
      unit: "ados.service",
    });
    expect(daemonUnit).toContain("Type=simple");
    expect(daemonUnit).toContain("ExecStart=ados daemon start --foreground");
    expect(daemonUnit).toContain("Restart=on-failure");
    for (const dependency of ["PartOf=", "BindsTo=", "Requires="]) {
      expect(daemonUnit).not.toContain(dependency);
    }
    const stateServiceUnit = renderStateServiceUnit({
      binary: "ados",
      stateDirectory: "/srv/state",
      environmentName: "ADOS_STATE_DIR",
      unit: "ados-state.service",
    });
    expect(stateServiceUnit).toContain("Type=simple");
    expect(stateServiceUnit).toContain("ExecStart=ados state service start --foreground");
    expect(stateServiceUnit).toContain("Restart=on-failure");
    expect(stateServiceUnit).toContain("KillMode=process");
    for (const dependency of ["PartOf=", "BindsTo=", "Requires="]) {
      expect(stateServiceUnit).not.toContain(dependency);
    }
  }, 30_000);

  test("TC-01 GH-417 core and adapter daemon units carry KillMode=process with no unit dependency, the state-service unit stays independent, and start confirms active with the service manager", () => {
    const coreUnit = renderSystemdUnit({
      binary: "ados",
      stateDirectory: "/srv/ados",
      environmentName: "ADOS_STATE_DIR",
      unit: "ados.service",
    });
    for (const expected of [
      "KillMode=process",
      "Type=simple",
      "ExecStart=ados daemon start --foreground",
      "Restart=on-failure",
    ]) {
      expect(coreUnit).toContain(expected);
    }
    for (const dependency of ["PartOf=", "BindsTo=", "Requires="]) {
      expect(coreUnit).not.toContain(dependency);
    }

    const memory = createMemorySupervisor();
    const adapterPort = createSupervisorAdapter({
      platform: "linux",
      configDirectory: "/config",
      unit: "ados.service",
      scope: "0123456789abcdef",
      environmentName: "ADOS_STATE_DIR",
      stateDirectory: "/srv/ados",
      fs: memory.fs,
      run: memory.run,
      nowIso: () => NOW,
    });
    const installed = installSupervisor(adapterPort, {
      unit: "ados.service",
      scope: "0123456789abcdef",
      stateDirectory: "/srv/ados",
      binary: "ados",
      environmentName: "ADOS_STATE_DIR",
      enableLinger: false,
    });
    expect(installed.ok).toBe(true);
    const adapterUnit = memory.files.get("/config/systemd/user/ados.service") ?? "";
    for (const expected of [
      "KillMode=process",
      "Type=simple",
      "ExecStart=ados daemon start --foreground",
      "Restart=on-failure",
      "Environment=ADOS_STATE_DIR=/srv/ados",
    ]) {
      expect(adapterUnit).toContain(expected);
    }
    for (const dependency of ["PartOf=", "BindsTo=", "Requires="]) {
      expect(adapterUnit).not.toContain(dependency);
    }

    const started = adapterPort.start({ unit: "ados.service" });
    expect(started).toEqual({ ok: true, active: true, unit: "ados.service" });
    expect(memory.commands).toContain("systemctl --user start ados.service");
    expect(memory.commands).toContain("systemctl --user is-active ados.service");

    const stateUnit = renderStateServiceUnit({
      binary: "ados",
      stateDirectory: "/srv/state",
      environmentName: "ADOS_STATE_DIR",
      unit: "ados-state.service",
    });
    for (const expected of [
      "KillMode=process",
      "Type=simple",
      "ExecStart=ados state service start --foreground",
      "Restart=on-failure",
    ]) {
      expect(stateUnit).toContain(expected);
    }
    for (const dependency of ["PartOf=", "BindsTo=", "Requires="]) {
      expect(stateUnit).not.toContain(dependency);
    }

    const inactiveMemory = createMemorySupervisor();
    const inactiveAdapter = createSupervisorAdapter({
      platform: "linux",
      configDirectory: "/config",
      unit: "ados.service",
      scope: "0123456789abcdef",
      environmentName: "ADOS_STATE_DIR",
      stateDirectory: "/srv/ados",
      fs: inactiveMemory.fs,
      run: (command, args) => {
        const result = inactiveMemory.run(command, args);
        if (command === "systemctl" && args.includes("is-active")) {
          return { status: 3, stdout: "inactive\n" };
        }
        return result;
      },
    });
    expect(inactiveAdapter.start({ unit: "ados.service" })).toMatchObject({
      ok: false,
      code: "daemon.state-recovery-failed",
      detail: "systemctl-not-active:inactive",
    });

    const unsupportedAdapter = createSupervisorAdapter({
      platform: "darwin",
      configDirectory: "/config",
      unit: "ados.service",
      scope: "0123456789abcdef",
      environmentName: "ADOS_STATE_DIR",
      stateDirectory: "/srv/ados",
      fs: memory.fs,
      run: memory.run,
    });
    expect(unsupportedAdapter.start({ unit: "ados.service" })).toMatchObject({
      ok: false,
      code: "daemon.supervisor-unsupported",
      platform: "darwin",
    });
  }, 30_000);

  test("GH-417 the supervisor adapter reports the unit process gone only when the service manager reports the unit inactive or failed with no main process", () => {
    const reportWith = (responses: {
      readonly active: { readonly status: number; readonly stdout?: string };
      readonly mainPid: { readonly status: number; readonly stdout?: string };
    }) =>
      createSupervisorAdapter({
        platform: "linux",
        configDirectory: "/config",
        unit: "ados.service",
        scope: "0123456789abcdef",
        environmentName: "ADOS_STATE_DIR",
        stateDirectory: "/srv/ados",
        fs: createMemorySupervisor().fs,
        run: (_command, args) => {
          if (args.includes("is-active")) return responses.active;
          if (args.some((arg) => arg.includes("MainPID"))) return responses.mainPid;
          return { status: 0 };
        },
        nowIso: () => NOW,
      }).reportProcessGone?.({ unit: "ados.service", pid: 7200, processGroupId: 7200 });

    expect(
      reportWith({
        active: { status: 0, stdout: "active\n" },
        mainPid: { status: 0, stdout: "7200\n" },
      }),
    ).toMatchObject({ ok: true, gone: false });
    expect(
      reportWith({
        active: { status: 3, stdout: "inactive\n" },
        mainPid: { status: 0, stdout: "0\n" },
      }),
    ).toMatchObject({
      ok: true,
      gone: true,
      detail: "unit-inactive:main-pid-0",
    });
    expect(
      reportWith({
        active: { status: 3, stdout: "failed\n" },
        mainPid: { status: 0, stdout: "7200\n" },
      }),
    ).toMatchObject({
      ok: true,
      gone: false,
    });
    const unsupported = createSupervisorAdapter({
      platform: "darwin",
      configDirectory: "/config",
      unit: "ados.service",
      scope: "0123456789abcdef",
      environmentName: "ADOS_STATE_DIR",
      stateDirectory: "/srv/ados",
      fs: createMemorySupervisor().fs,
      run: createMemorySupervisor().run,
      nowIso: () => NOW,
    });
    expect(unsupported.reportProcessGone?.({ unit: "ados.service" })).toMatchObject({
      ok: false,
      code: "daemon.supervisor-unsupported",
    });
  }, 30_000);

  test("TC-02 GH-417 repeated drain and immediate stop and start cycles signal only owned daemon pids, keep healthy lane process trees alive, confirm start with the service manager and keep one daemon owner", async () => {
    const harness = createMountHarness({ label: "gh417-supervisor-cycles" });
    const laneTrees: Array<{ readonly pid: number; readonly stop: () => void }> = [];
    try {
      const unit = `${harness.brand.binaryName}-daemon.service`;
      const scope = scopeOf(harness.stateDirectory);
      const envName = stateDirectoryName(harness.brand);
      const memory = createMemorySupervisor();
      const adapterPort = createSupervisorAdapter({
        platform: "linux",
        configDirectory: `${harness.root}/config`,
        unit,
        scope,
        environmentName: envName,
        stateDirectory: harness.stateDirectory,
        fs: memory.fs,
        run: memory.run,
        nowIso: () => NOW,
      });
      const installed = installSupervisor(adapterPort, {
        unit,
        scope,
        stateDirectory: harness.stateDirectory,
        binary: "/bin/ados",
        environmentName: envName,
        enableLinger: false,
      });
      expect(installed.ok).toBe(true);

      const spawnLaneTree = (): { readonly pid: number; readonly stop: () => void } => {
        const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000);"], {
          stdio: "ignore",
        });
        if (child.pid === undefined) throw new Error("lane process tree did not spawn");
        const record = {
          pid: child.pid,
          stop: () => {
            try {
              child.kill("SIGKILL");
            } catch {
              // already gone
            }
          },
        };
        laneTrees.push(record);
        return record;
      };

      let tokenOrdinal = 0;
      const tokens = (): Record<string, () => string> => {
        const next = (prefix: string) => () => {
          tokenOrdinal += 1;
          return `${prefix}-${tokenOrdinal}`;
        };
        return {
          newFenceToken: next("fence"),
          newLockToken: next("lock"),
          newInstanceId: next("instance"),
        };
      };

      const ownerPids: number[] = [];
      const signalledPids: number[] = [];
      const lanePids: number[] = [];
      for (const [index, mode] of (
        ["drain", "immediate", "drain", "immediate"] as const
      ).entries()) {
        const ownerPid = 5000 + index;
        ownerPids.push(ownerPid);
        const laneA = spawnLaneTree();
        const laneB = spawnLaneTree();
        lanePids.push(laneA.pid, laneB.pid);

        const runtime = createDaemonCommandRuntime(
          mountComposition(harness, { pid: ownerPid, supervisor: adapterPort, ...tokens() }),
        );
        const started = await runtime.start({ foreground: false });
        expect("error" in started).toBe(false);
        appendLane(harness.store, {
          ref: `GH-417-${index}`,
          state: "delivering",
          spawnOrdinal: 1,
          processId: laneA.pid,
        });
        appendLane(harness.store, {
          ref: `GH-418-${index}`,
          state: "delivering",
          spawnOrdinal: 1,
          processId: laneB.pid,
        });

        const contender = createDaemonCommandRuntime(
          mountComposition(harness, { pid: 9000 + index, supervisor: adapterPort, ...tokens() }),
        );
        const refused = await contender.start({ foreground: false });
        expect("error" in refused).toBe(true);
        if ("error" in refused) expect(refused.error.code).toBe("daemon.already-running");

        const held = harness.lock.read();
        expect(held.state).toBe("held");
        if (held.state === "held") expect(held.record.pid).toBe(ownerPid);

        const signalsBefore = harness.processPort.signals.length;
        const crossProcess = createDaemonCommandRuntime(
          mountComposition(harness, { pid: 8000 + index, supervisor: adapterPort, ...tokens() }),
        );
        // The cross-process stop signals and waits for the daemon's own
        // terminal release; the owner stops as it would on that signal.
        const stopping = crossProcess.stop({ mode });
        const ownStop = await runtime.stop({ mode });
        const stopped = await stopping;
        expect("error" in stopped).toBe(false);
        if (!("error" in stopped)) {
          expect(stopped.data.result).toBe(mode === "drain" ? "draining" : "stopped");
        }
        const emitted = harness.processPort.signals.slice(signalsBefore);
        expect(emitted).toEqual([
          { pid: ownerPid, signal: mode === "drain" ? "SIGTERM" : "SIGINT" },
        ]);
        for (const call of emitted) {
          expect(lanePids).not.toContain(call.pid);
          signalledPids.push(call.pid);
        }

        expect("error" in ownStop).toBe(false);
        expect(harness.lock.read().state).toBe("absent");
        for (const tree of [laneA, laneB]) {
          expect(isProcessAlive(tree.pid)).toBe(true);
        }
        if (mode === "drain") {
          const lanes = readDaemonLanes(harness.store);
          expect(lanes.ok).toBe(true);
          if (lanes.ok) {
            const latest = new Map<string, string>();
            for (const lane of lanes.records) latest.set(lane.ref, lane.state);
            expect(latest.get(`GH-417-${index}`)).toBe("detached");
            expect(latest.get(`GH-418-${index}`)).toBe("detached");
          }
        }

        const startedAgain = adapterPort.start({ unit });
        expect(startedAgain).toEqual({ ok: true, active: true, unit });
        expect(
          memory.commands.filter((entry) => entry === `systemctl --user start ${unit}`),
        ).toHaveLength(index + 1);
        expect(
          memory.commands.filter((entry) => entry === `systemctl --user is-active ${unit}`),
        ).toHaveLength(index + 1);
      }

      expect(new Set(signalledPids)).toEqual(new Set(ownerPids));
      for (const pid of lanePids) expect(isProcessAlive(pid)).toBe(true);

      const instances = readDaemonInstance(harness.store);
      expect(instances.ok).toBe(true);
      if (instances.ok) {
        expect(instances.records.filter((record) => record.operation === "acquired")).toHaveLength(
          4,
        );
        expect(
          instances.records.filter(
            (record) => record.operation === "released" || record.operation === "immediate-stop",
          ),
        ).toHaveLength(4);
        expect(instances.latest?.operation).toBe("immediate-stop");
      }
    } finally {
      for (const tree of laneTrees) tree.stop();
      harness.dispose();
    }
  }, 30_000);

  test.skipIf(!SYSTEMD_USER_MANAGER_AVAILABLE)(
    `TC-03 GH-417 Linux systemd user-manager integration drain stop leaves one lane process tree alive and the lane detached and keeps it alive across one restart (skipped with ${SYSTEMD_USER_MANAGER_UNAVAILABLE} elsewhere)`,
    async () => {
      const root = temp();
      const stateDir = join(root, "state");
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const unitName = `gh417-integration-${globalThis.crypto.randomUUID().slice(0, 8)}.service`;
      const configHome = systemdConfigHome();
      const unitDir = join(configHome, "systemd", "user");
      mkdirSync(unitDir, { recursive: true });
      const unitPath = join(unitDir, unitName);
      const envName = "GH417_STATE_DIR";
      const lanePidFile = join(stateDir, "lane.pid");
      const laneChildPidFile = join(stateDir, "lane-child.pid");
      const outputFile = join(stateDir, "lane-output.log");
      const ownerPidFile = join(stateDir, "daemon-owner.pid");
      const workerScriptPath = join(root, "lane-worker.ts");
      const laneScriptPath = join(root, "lane.ts");
      const daemonScriptPath = join(root, "unit-daemon.ts");

      const workerSource = [
        `#!${process.execPath}`,
        `import { appendFileSync, writeFileSync } from "node:fs";`,
        `writeFileSync(${JSON.stringify(laneChildPidFile)}, String(process.pid) + ${JSON.stringify("\n")});`,
        `let tick = 0;`,
        `setInterval(() => { tick += 1; appendFileSync(${JSON.stringify(outputFile)}, "tick-" + tick + ${JSON.stringify("\n")}); }, 100);`,
      ].join("\n");
      const laneSource = [
        `#!${process.execPath}`,
        `import { spawn } from "node:child_process";`,
        `import { writeFileSync } from "node:fs";`,
        `writeFileSync(${JSON.stringify(lanePidFile)}, String(process.pid) + ${JSON.stringify("\n")});`,
        `spawn(${JSON.stringify(workerScriptPath)}, [], { stdio: "ignore" });`,
        `setInterval(() => {}, 1000);`,
      ].join("\n");
      const daemonSource = [
        `#!${process.execPath}`,
        `import { existsSync, readFileSync, writeFileSync } from "node:fs";`,
        `import { spawn } from "node:child_process";`,
        `const stateDirectory = process.env[${JSON.stringify(envName)}] ?? "";`,
        `const { createDaemonCommandRuntime } = await import(${JSON.stringify(repoTsUrl("packages/cli/src/daemon-compose.ts"))});`,
        `const { createDaemonLockPort, createNodeStateEdge, createSingleStateStore } = await import(${JSON.stringify(repoTsUrl("packages/core/src/state/index.ts"))});`,
        `const { resolveDaemonSettings } = await import(${JSON.stringify(repoTsUrl("packages/core/src/config/index.ts"))});`,
        `const { DAEMON_LANE_PAYLOAD_SCHEMA, STATE_SCHEMA_VERSION } = await import(${JSON.stringify(repoTsUrl("packages/core/src/contracts/index.ts"))});`,
        `const { appendDaemonLane, readDaemonLanes } = await import(${JSON.stringify(repoTsUrl("packages/core/src/app/index.ts"))});`,
        `const lanePidFile = ${JSON.stringify(lanePidFile)};`,
        `const ownerPidFile = ${JSON.stringify(ownerPidFile)};`,
        `const laneScript = ${JSON.stringify(laneScriptPath)};`,
        `const alive = (pid) => { if (!Number.isInteger(pid) || pid <= 0) return false; try { process.kill(pid, 0); return true; } catch (error) { return error?.code === "EPERM"; } };`,
        `let lanePid = 0;`,
        `if (existsSync(lanePidFile)) { const parsed = Number.parseInt(readFileSync(lanePidFile, "utf8").trim(), 10); if (alive(parsed)) lanePid = parsed; }`,
        `if (lanePid === 0) { const child = spawn(laneScript, [], { stdio: "ignore", env: process.env }); lanePid = child.pid ?? 0; }`,
        `const settings = resolveDaemonSettings({}, {}, { stateDirectory });`,
        `if (!settings.ok) process.exit(3);`,
        `const store = createSingleStateStore({ level: "local", workspaceId: "default", fenceNamespace: "cli", schemaVersion: STATE_SCHEMA_VERSION, stateDirectory }, { driver: "jsonl", edge: createNodeStateEdge() });`,
        `const runtime = createDaemonCommandRuntime({`,
        `  store,`,
        `  lock: createDaemonLockPort(createNodeStateEdge(), stateDirectory),`,
        `  settings: settings.value,`,
        `  restartBound: 3,`,
        `  stateDirectory,`,
        `  unit: ${JSON.stringify(unitName)},`,
        `  binary: process.argv[1] ?? "",`,
        `  environmentName: ${JSON.stringify(envName)},`,
        `  pid: process.pid,`,
        `  newFenceToken: () => crypto.randomUUID(),`,
        `  newLockToken: () => crypto.randomUUID(),`,
        `  newInstanceId: () => crypto.randomUUID(),`,
        `});`,
        `const started = await runtime.start({ foreground: false });`,
        `if ("error" in started) process.exit(2);`,
        `writeFileSync(ownerPidFile, String(process.pid) + ${JSON.stringify("\n")});`,
        `const lanes = readDaemonLanes(store);`,
        `if (lanes.ok && lanes.records.length === 0) {`,
        `  appendDaemonLane(store, "gh417-unit-lane", {`,
        `    schema: DAEMON_LANE_PAYLOAD_SCHEMA,`,
        `    ref: "GH-417",`,
        `    state: "delivering",`,
        `    processId: lanePid,`,
        `    spawnOrdinal: 1,`,
        `    recordedAt: new Date().toISOString(),`,
        `  });`,
        `}`,
        `const mode = await new Promise((resolve) => {`,
        `  process.once("SIGTERM", () => resolve("drain"));`,
        `  process.once("SIGINT", () => resolve("immediate"));`,
        `});`,
        `await runtime.stop({ mode });`,
        `process.exit(0);`,
      ].join("\n");

      writeFileSync(workerScriptPath, workerSource, { mode: 0o755 });
      chmodSync(workerScriptPath, 0o755);
      writeFileSync(laneScriptPath, laneSource, { mode: 0o755 });
      chmodSync(laneScriptPath, 0o755);
      writeFileSync(daemonScriptPath, daemonSource, { mode: 0o755 });
      chmodSync(daemonScriptPath, 0o755);
      writeFileSync(
        unitPath,
        renderSystemdUnit({
          binary: daemonScriptPath,
          stateDirectory: stateDir,
          environmentName: envName,
          unit: unitName,
          workingDirectory: root,
        }),
      );

      const systemctlEnvironment = {
        ...systemdUserEnvironment(),
        XDG_CONFIG_HOME: configHome,
      };
      const systemctl = (...args: readonly string[]) =>
        spawnSync("systemctl", ["--user", ...args], {
          encoding: "utf8",
          env: systemctlEnvironment,
        });
      const readPidFile = (path: string): number | undefined => {
        if (!existsSync(path)) return undefined;
        const parsed = Number.parseInt(readFileSync(path, "utf8").trim(), 10);
        return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
      };
      const readLaneRecord = () => {
        const lanes = readDaemonLanes(store);
        if (!lanes.ok) return undefined;
        for (const lane of [...lanes.records].reverse()) {
          if (lane.ref === "GH-417") return lane;
        }
        return undefined;
      };
      const store = openMountStore(stateDir);

      try {
        const reloaded = systemctl("daemon-reload");
        expect(reloaded.status, reloaded.stderr).toBe(0);
        const started = systemctl("start", unitName);
        expect(started.status, started.stderr).toBe(0);

        const lanePid = await waitFor(
          () => {
            const pid = readPidFile(lanePidFile);
            return pid !== undefined && isProcessAlive(pid) ? pid : undefined;
          },
          10_000,
          "the lane leader pid",
        );
        const laneChildPid = await waitFor(
          () => {
            const pid = readPidFile(laneChildPidFile);
            return pid !== undefined && isProcessAlive(pid) ? pid : undefined;
          },
          10_000,
          "the lane child pid",
        );
        const firstOwnerPid = await waitFor(
          () => {
            const pid = readPidFile(ownerPidFile);
            const instance = readDaemonInstance(store);
            return pid !== undefined &&
              isProcessAlive(pid) &&
              instance.ok &&
              instance.latest?.operation === "acquired" &&
              instance.latest.pid === pid
              ? pid
              : undefined;
          },
          10_000,
          "the daemon owner pid",
        );

        const beforeOutput = existsSync(outputFile) ? statSync(outputFile).size : 0;
        await waitFor(
          () =>
            existsSync(outputFile) && statSync(outputFile).size > beforeOutput ? true : undefined,
          10_000,
          "lane output before stop",
        );
        expect(readLaneRecord()?.state).toBe("delivering");

        const stopped = systemctl("stop", unitName);
        expect(stopped.status, stopped.stderr).toBe(0);
        expect(isProcessAlive(lanePid)).toBe(true);
        expect(isProcessAlive(laneChildPid)).toBe(true);
        await waitFor(
          () => (readLaneRecord()?.state === "detached" ? true : undefined),
          10_000,
          "the durable detached lane record",
        );
        const attachedOutputAfterStop = statSync(outputFile).size;
        await waitFor(
          () => (statSync(outputFile).size > attachedOutputAfterStop ? true : undefined),
          10_000,
          "lane output continuing after stop",
        );
        expect(isProcessAlive(lanePid)).toBe(true);
        expect(isProcessAlive(laneChildPid)).toBe(true);
        expect(systemctl("is-active", unitName).stdout.trim()).not.toBe("active");

        const restarted = systemctl("start", unitName);
        expect(restarted.status, restarted.stderr).toBe(0);
        const restartedOwnerPid = await waitFor(
          () => {
            const pid = readPidFile(ownerPidFile);
            const active = systemctl("is-active", unitName).stdout.trim();
            return pid !== undefined &&
              pid !== firstOwnerPid &&
              isProcessAlive(pid) &&
              active === "active"
              ? pid
              : undefined;
          },
          10_000,
          "the restarted daemon owner",
        );
        expect(isProcessAlive(lanePid)).toBe(true);
        expect(isProcessAlive(laneChildPid)).toBe(true);
        expect(readPidFile(lanePidFile)).toBe(lanePid);
        const outputBeforeRestart = statSync(outputFile).size;
        await waitFor(
          () => (statSync(outputFile).size > outputBeforeRestart ? true : undefined),
          10_000,
          "lane output continuing after restart",
        );
        expect(readLaneRecord()?.state).toBe("detached");

        const mainPid = systemctl("show", "--property=MainPID", "--value", unitName).stdout.trim();
        expect(mainPid).toBe(String(restartedOwnerPid));
        const instances = readDaemonInstance(store);
        expect(instances.ok).toBe(true);
        if (instances.ok) {
          const acquisitions = instances.records.filter(
            (record) => record.operation === "acquired" || record.operation === "taken-over",
          );
          expect(acquisitions).toHaveLength(2);
          expect(instances.latest?.pid).toBe(restartedOwnerPid);
          expect(instances.latest?.operation).toBe("acquired");
        }
        expect(systemctl("is-active", unitName).stdout.trim()).toBe("active");
      } finally {
        systemctl("stop", unitName);
        systemctl("reset-failed", unitName);
        for (const path of [laneChildPidFile, lanePidFile, ownerPidFile]) {
          const pid = readPidFile(path);
          if (pid !== undefined && isProcessAlive(pid)) {
            try {
              process.kill(pid, "SIGKILL");
            } catch {
              // already gone
            }
          }
        }
        rmSync(unitPath, { force: true });
        systemctl("daemon-reload");
        rmSync(root, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test("a composition with no supported adapter refuses instead of reporting installed", async () => {
    const root = temp();
    try {
      const { store } = openStore(makeIdentity(root));
      const lock = createDaemonLockPort(createTestEdge(), root);
      const runtime = createDaemonCommandRuntime({
        store,
        lock,
        settings: settings(root),
        restartBound: 3,
        stateDirectory: root,
        unit: "ados.service",
        binary: "ados",
        environmentName: "ADOS_STATE_DIR",
        platform: "darwin",
        clock: clock(),
        newFenceToken: () => "f",
        newLockToken: () => "l",
        newInstanceId: () => "i",
      });
      const installed = await runtime.install();
      expect("error" in installed).toBe(true);
      if ("error" in installed) {
        expect(installed.error.code).toBe("daemon.supervisor-unsupported");
        expect(installed.error.summary).toContain("darwin");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
